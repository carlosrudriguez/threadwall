/**
 * Places the route map's cards in columns by step, and draws the lines between them so that none crosses a card.
 * The critical route is the straight first row. A line that passes a column gets a thin lane of its own there.
 * Works only from the graph in routeGraph.ts, so the same plan always gives the same picture.
 */
import type { RouteGraph, RouteNode } from "./routeGraph";

/** One card, or a stack of alike ones. A guest belongs to another area than the one shown. */
export type MapCard = { key: string; ids: string[]; step: number; x: number; y: number; critical: boolean; guest: boolean };
export type MapLine = {
  path: string;
  /** The pairs of cards it connects, by key. Lines to the same card share their last part. */
  links: { from: string; to: string }[];
  critical: boolean;
  /** Passes at least one column. */
  far: boolean;
  /** Where it arrives, or null for a part that ends in a lane. */
  arrow: [number, number] | null;
  lane?: { x: number; y: number };
};
export type MapLayout = { cards: MapCard[]; lines: MapLine[]; width: number; height: number; steps: number };

export const CARD = { width: 190, height: 60, gap: 46, row: 12 };
/** The column of settled work at the start, and the headings above the cards. */
export const MAP = { rail: 62, top: 50 };
const LANE = { height: 12, row: 6 };
const PASSES = 24;

export const columnAt = (step: number) => MAP.rail + CARD.gap + step * (CARD.width + CARD.gap);

type Spot = { at: number; step: number; height: number; y: number; into: Spot[]; out: Spot[]; card?: MapCard };
type Link = { from: MapCard; to: MapCard; chain: Spot[]; critical: boolean };

const middle = (spot: Spot) => spot.y + spot.height / 2;
const room = (spot: Spot) => spot.height + (spot.card ? CARD.row : LANE.row);
const mean = (spots: Spot[]) => spots.reduce((sum, spot) => sum + middle(spot), 0) / spots.length;

/** How many pairs of these lines cross between two columns, counted as pairs in the wrong order. */
function crossings(lines: [number, number][]) {
  const ends = [...new Set(lines.map(([, to]) => to))].toSorted((a, b) => a - b);
  const rank = new Map(ends.map((to, index) => [to, index + 1]));
  const tree = new Array<number>(ends.length + 1).fill(0);
  let total = 0;
  lines.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, to], seen) => {
    let below = 0;
    for (let i = rank.get(to)!; i; i -= i & -i) below += tree[i]!;
    total += seen - below;
    for (let i = rank.get(to)!; i <= ends.length; i += i & -i) tree[i]!++;
  });
  return total;
}

/** Alike threads share a card: from three with the same state, words and links, or from two guests of one area. */
function groupCards(shown: RouteNode[], after: Map<string, string[]>, area: string | undefined, wordsOf: (id: string) => string) {
  const groups = new Map<string, RouteNode[]>();
  const guest = (node: RouteNode) => area !== undefined && !node.critical && node.area !== area;
  for (const node of shown) {
    const key = JSON.stringify(node.critical ? [node.id] : guest(node) ? ["guest", node.area, node.step, node.state, wordsOf(node.id), !!node.thread]
      : [node.step, node.state, wordsOf(node.id), !!node.thread, node.area, node.links, after.get(node.id)]);
    groups.set(key, [...groups.get(key) ?? [], node]);
  }
  return [...groups.values()].flatMap(group => group.length > (guest(group[0]!) ? 1 : 2) ? [group] : group.map(node => [node]))
    .map((group): MapCard => ({ key: group[0]!.id, ids: group.map(node => node.id), step: group[0]!.step, x: columnAt(group[0]!.step), y: 0,
      critical: group[0]!.critical, guest: guest(group[0]!) }));
}

/** Connects the cards column by column. Lines that go to the same card share their lanes. */
function connect(cards: MapCard[], open: RouteGraph["open"]) {
  const spots: Spot[] = cards.map((card, at) => ({ at, step: card.step, height: CARD.height, y: 0, into: [], out: [], card }));
  const spotOf = new Map(spots.flatMap(spot => spot.card!.ids.map(id => [id, spot] as const)));
  const lanes = new Map<string, Spot>();
  const links = new Map<string, Link>();
  const join = (a: Spot, b: Spot) => { if (!a.out.includes(b)) { a.out.push(b); b.into.push(a); } };
  for (const end of spots.slice()) for (const id of end.card!.ids) for (const earlier of open.get(id)!.links) {
    const start = spotOf.get(earlier);
    if (!start || links.has(start.at + ">" + end.at)) continue;
    const chain = [start];
    for (let step = start.step + 1; step < end.step; step++) {
      const key = end.at + "@" + step;
      let lane = lanes.get(key);
      if (!lane) {
        lane = { at: spots.length, step, height: LANE.height, y: 0, into: [], out: [] };
        lanes.set(key, lane);
        spots.push(lane);
      }
      join(chain.at(-1)!, lane);
      chain.push(lane);
    }
    join(chain.at(-1)!, end);
    chain.push(end);
    links.set(start.at + ">" + end.at, { from: start.card!, to: end.card!, chain,
      critical: start.card!.critical && end.card!.critical && end.step === start.step + 1 });
  }
  return { spots, links: [...links.values()] };
}

/** Orders each column to cross as few lines as possible, then moves cards towards their neighbours. */
function arrange(spots: Spot[], steps: number) {
  const first = spots.filter(spot => spot.card?.critical);
  const top = first.length ? MAP.top + CARD.height + 26 : MAP.top;
  let columns: Spot[][] = Array.from({ length: steps }, () => []);
  for (const spot of spots) if (!spot.card?.critical) columns[spot.step]!.push(spot);
  for (const spot of first) spot.y = MAP.top;
  const pack = (column: Spot[]) => {
    let y = top;
    for (const spot of column) { spot.y = y; y += room(spot); }
  };
  const byStep: Spot[][] = Array.from({ length: steps }, () => []);
  for (const spot of spots) byStep[spot.step]!.push(spot);
  const crossed = () => byStep.reduce((sum, column) =>
    sum + crossings(column.flatMap(a => a.out.map((b): [number, number] => [middle(a), middle(b)]))), 0);
  columns.forEach(pack);
  let best = { crossed: crossed(), columns: columns.map(column => [...column]) };
  for (let pass = 0; pass < PASSES && best.crossed; pass++) {
    const forwards = pass % 2 === 0;
    for (const column of forwards ? columns : columns.toReversed()) {
      const want = new Map(column.map(spot => {
        const near = forwards ? spot.into : spot.out;
        return [spot, near.length ? mean(near) : forwards ? spot.y : Infinity];
      }));
      column.sort((a, b) => want.get(a)! === want.get(b)! ? 0 : want.get(a)! - want.get(b)!);
      pack(column);
    }
    const now = crossed();
    if (now < best.crossed) best = { crossed: now, columns: columns.map(column => [...column]) };
  }
  columns = best.columns;
  columns.forEach(pack);

  const bottom = columns.reduce((most, column) => Math.max(most, column.reduce((y, spot) => y + room(spot), top)), top);
  // The first column stays packed, as it holds what can go on now.
  for (let pass = 0; pass < 3; pass++) for (const column of columns.slice(1)) {
    let rest = column.reduce((sum, spot) => sum + room(spot), 0);
    let y = top;
    for (const spot of column) {
      const near = spot.into.filter(from => !from.card?.critical);
      spot.y = Math.max(y, Math.min(near.length ? mean(near) - spot.height / 2 : spot.y, bottom - rest));
      y = spot.y + room(spot);
      rest -= room(spot);
    }
  }
  return bottom;
}

/** One piece for each stretch between two columns, and one for each lane, however many lines share it. */
function drawLines(links: Link[]): MapLine[] {
  const pieces = new Map<string, MapLine>();
  for (const { from, to, chain, critical } of links) {
    const far = chain.length > 2;
    const add = (key: string, make: () => Pick<MapLine, "path" | "arrow" | "lane">) => {
      const piece = pieces.get(key) ?? { ...make(), links: [], critical: false, far: true };
      pieces.set(key, piece);
      piece.links.push({ from: from.key, to: to.key });
      piece.far &&= far;
      piece.critical ||= critical;
    };
    chain.slice(1).forEach((spot, index) => {
      const earlier = chain[index]!;
      const [x1, y1, y2] = [columnAt(earlier.step) + CARD.width, middle(earlier), middle(spot)];
      const x2 = columnAt(spot.step) - (spot.card ? 6 : 0);
      const bend = CARD.gap / 2;
      add(earlier.at + ">" + spot.at, () => ({ path: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`,
        arrow: spot.card ? [x2 - 1, y2] : null }));
      if (!spot.card) add("lane" + spot.at, () => ({ path: `M${x2},${y2} H${x2 + CARD.width}`, arrow: null, lane: { x: x2, y: y2 } }));
    });
  }
  // The critical route last, so it lies on top.
  return [...pieces.values()].toSorted((a, b) => Number(a.critical) - Number(b.critical));
}

/**
 * With an area: its threads, what they wait for directly, and the critical route. `wordsOf` gives what a card must say
 * beyond its state, so that a stack never hides a request.
 */
export function layoutMap({ open, loose }: RouteGraph, area?: string, wordsOf: (id: string) => string = () => ""): MapLayout {
  const apart = new Set(loose);
  const connected = [...open.values()].filter(node => !apart.has(node.id));
  const own = connected.filter(node => node.area === area);
  const near = new Set(own.flatMap(node => [node.id, ...node.links]));
  const shown = area === undefined ? connected : connected.filter(node => node.critical || near.has(node.id));
  if (!shown.length) return { cards: [], lines: [], width: 0, height: 0, steps: 0 };
  const after = new Map(connected.map(node => [node.id, [] as string[]]));
  for (const node of connected) for (const id of node.links) after.get(id)!.push(node.id);
  const cards = groupCards(shown, after, area, wordsOf);
  const steps = Math.max(...cards.map(card => card.step)) + 1;
  const { spots, links } = connect(cards, open);
  const bottom = arrange(spots, steps);
  for (const { card, y } of spots) if (card) card.y = y;
  return { cards: cards.toSorted((a, b) => a.step - b.step || a.y - b.y), lines: drawLines(links), steps,
    width: columnAt(steps - 1) + CARD.width + 8, height: bottom + 6 };
}
