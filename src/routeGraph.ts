/**
 * Works out the route through an orchestrator's plan: what is finished, what can start, and the critical route.
 * Joins the plan's items with the state of their threads. Imports only types, so Node can test it.
 */
import type { PlanItem } from "./plan";

/** `unknown` is a thread that could not be looked up, which may well exist. */
export type WorkState = "settled" | "working" | "review" | "todo" | "missing" | "unknown";
/**
 * `moved` is a thread that the user has put in the other column: a finished one in To do, which only settling would
 * end, or one that never ran in Review.
 */
export type Work = PlanItem & { state: WorkState; moved?: true };
export type RouteNode = Work & {
  /** Column on the map. 0 waits for nothing unfinished. */
  step: number;
  /** Direct unfinished dependencies, as the plan gives them. */
  waits: string[];
  /** The same without those that another one already implies. Only these are drawn. */
  links: string[];
  /** Everything unfinished ahead of it, and behind it. */
  before: string[];
  holds: string[];
  ready: boolean;
  /** At work or finished although something it waits for is known not to be. */
  early: boolean;
  critical: boolean;
};
export type RouteGraph = {
  open: Map<string, RouteNode>;
  settled: Work[];
  /** Unfinished, with no unfinished link in either direction. */
  loose: string[];
  route: string[];
  /** How many chains are as long as the route. */
  ties: number;
  /** Items that wait for each other, in order. */
  loop: string[];
  /** In the plan's order, whatever is finished. */
  areas: string[];
};

/** More unfinished threads than this are shown by area. */
const AREA_LIMIT = 60;

/**
 * Gives each item its state. A thread of its own always decides. Items that share a thread, or have none, can only
 * be finished by the plan's word, and a shared thread is at work only on those that wait for nothing.
 */
export function joinWork(items: PlanItem[], stateOf: (thread: string) => WorkState, isMoved: (thread: string) => boolean = () => false): Work[] {
  const uses = new Map<string, number>();
  for (const { thread } of items) if (thread) uses.set(thread, (uses.get(thread) ?? 0) + 1);
  const shared = (item: PlanItem) => !!item.thread && uses.get(item.thread)! > 1;
  const live = (item: PlanItem) => item.thread ? stateOf(item.thread) : "todo";
  const finished = new Set(items.filter(item => live(item) === "settled" || item.done && (!item.thread || shared(item)))
    .map(item => item.id));
  return items.map(item => {
    if (finished.has(item.id)) return { ...item, state: "settled" };
    const state = live(item);
    const held = shared(item) && state !== "missing" && state !== "unknown" && item.after.some(id => !finished.has(id));
    if (held) return { ...item, state: "todo" };
    return { ...item, state, ...(item.thread && isMoved(item.thread) && { moved: true }) };
  });
}

/** The first loop found, in the order its items wait for each other, and the link that closes it. */
function findLoop(waits: Map<string, string[]>) {
  const done = new Set<string>();
  for (const start of waits.keys()) {
    // Walked with a list and not by recursion, as a plan can be one very long chain.
    const path: { id: string; next: number }[] = done.has(start) ? [] : [{ id: start, next: 0 }];
    const on = new Set(path.map(step => step.id));
    while (path.length) {
      const top = path.at(-1)!;
      const id = waits.get(top.id)![top.next++];
      if (id === undefined) {
        on.delete(top.id);
        done.add(top.id);
        path.pop();
      } else if (on.has(id)) {
        return { ids: path.slice(path.findIndex(step => step.id === id)).map(step => step.id), from: top.id, to: id };
      } else if (!done.has(id)) {
        path.push({ id, next: 0 });
        on.add(id);
      }
    }
  }
  return null;
}

/** Every item after all it waits for. Needs a plan without loops. */
function inOrder(waits: Map<string, string[]>, after: Map<string, string[]>) {
  const left = new Map([...waits].map(([id, list]) => [id, list.length]));
  const order = [...waits.keys()].filter(id => !left.get(id));
  for (const id of order) for (const next of after.get(id)!) {
    left.set(next, left.get(next)! - 1);
    if (!left.get(next)) order.push(next);
  }
  return order;
}

const moving: Record<WorkState, number> = { working: 3, review: 2, todo: 1, missing: 0, unknown: 0, settled: 0 };

/** The longest chain. Equal ones go by minutes, if all are known, then to the one already moving, then to the one that holds up most. */
function criticalRoute(nodes: RouteNode[], order: Map<string, number>): Pick<RouteGraph, "route" | "ties"> {
  const timed = nodes.every(node => node.minutes !== undefined);
  type Chain = { node: RouteNode; start: RouteNode; total: number; ways: number; from: Chain | null };
  const before = (a: RouteNode, b: RouteNode) => moving[b.state] - moving[a.state] || b.holds.length - a.holds.length
    || order.get(a.id)! - order.get(b.id)!;
  const better = (a: Chain, b: Chain) => b.total - a.total || before(a.start, b.start) || before(a.node, b.node);
  const chains = new Map<string, Chain>();
  const pick = (list: Chain[]) => {
    const best = list.toSorted(better)[0]!;
    return { best, ways: list.reduce((sum, chain) => sum + (chain.total === best.total ? chain.ways : 0), 0) };
  };
  for (const node of nodes) {
    const minutes = timed ? node.minutes! : 0;
    const earlier = node.links.map(id => chains.get(id)!).filter(chain => chain.node.step === node.step - 1);
    if (!earlier.length) {
      chains.set(node.id, { node, start: node, total: minutes, ways: 1, from: null });
      continue;
    }
    const { best, ways } = pick(earlier);
    chains.set(node.id, { node, start: best.start, total: best.total + minutes, ways, from: best });
  }
  const last = nodes.reduce((most, node) => Math.max(most, node.step), 0);
  const { best, ways } = pick(nodes.filter(node => node.step === last).map(node => chains.get(node.id)!));
  const route: string[] = [];
  for (let chain: Chain | null = best; chain; chain = chain.from) route.unshift(chain.node.id);
  return { route, ties: ways };
}

export function buildRoute(work: Work[]): RouteGraph {
  const settled = work.filter(item => item.state === "settled");
  const unfinished = work.filter(item => item.state !== "settled");
  const ids = new Set(unfinished.map(item => item.id));
  const waits = new Map(unfinished.map(item => [item.id, item.after.filter(id => ids.has(id))]));

  // The link that closes a loop is left out, so the rest can still be drawn.
  const usable = new Map(waits);
  let loop: string[] = [];
  for (let found = findLoop(usable); found; found = findLoop(usable)) {
    if (!loop.length) loop = found.ids;
    const { from, to } = found;
    usable.set(from, usable.get(from)!.filter(id => id !== to));
  }

  const after = new Map(unfinished.map(item => [item.id, [] as string[]]));
  for (const [id, list] of usable) for (const earlier of list) after.get(earlier)!.push(id);
  const order = inOrder(usable, after);
  const place = new Map(order.map((id, at) => [id, at]));
  const before = new Map<string, Set<string>>();
  const links = new Map<string, string[]>();
  for (const id of order) {
    // From the latest back: whatever it waits for that a later one already implies is behind that one, and needs no line.
    const behind = new Set<string>();
    const kept = new Set<string>();
    for (const earlier of usable.get(id)!.toSorted((a, b) => place.get(b)! - place.get(a)!)) {
      if (behind.has(earlier)) continue;
      kept.add(earlier);
      behind.add(earlier);
      for (const far of before.get(earlier)!) behind.add(far);
    }
    before.set(id, behind);
    links.set(id, usable.get(id)!.filter(earlier => kept.has(earlier)));
  }
  const holds = new Map(unfinished.map(item => [item.id, [] as string[]]));
  for (const id of order) for (const earlier of before.get(id)!) holds.get(earlier)!.push(id);

  const byId = new Map(unfinished.map(item => [item.id, item]));
  const made = new Map<string, RouteNode>();
  for (const id of order) {
    const item = byId.get(id)!;
    made.set(id, { ...item, waits: waits.get(id)!, links: links.get(id)!, before: [...before.get(id)!], holds: holds.get(id)!,
      step: links.get(id)!.reduce((most, earlier) => Math.max(most, made.get(earlier)!.step + 1), 0),
      ready: item.state === "todo" && !item.moved && !waits.get(id)!.length,
      early: (item.state === "working" || item.state === "review" && !item.moved)
        && waits.get(id)!.some(earlier => !["missing", "unknown"].includes(byId.get(earlier)!.state)), critical: false });
  }
  const loose = unfinished.filter(({ id }) => !before.get(id)!.size && !holds.get(id)!.length).map(item => item.id);
  const apart = new Set(loose);
  const connected = order.filter(id => !apart.has(id)).map(id => made.get(id)!);
  const { route, ties } = connected.length && !loop.length
    ? criticalRoute(connected, new Map(unfinished.map((item, index) => [item.id, index]))) : { route: [], ties: 0 };
  for (const id of route) made.get(id)!.critical = true;
  return { open: new Map(unfinished.map(({ id }) => [id, made.get(id)!])), settled, loose, route, ties, loop,
    areas: [...new Set(work.flatMap(({ area }) => area ? [area] : []))].toSorted((a, b) => Number(a === OTHER) - Number(b === OTHER)) };
}

const OTHER = "Other";
/** Gives items without an area a shared one, so that none is left out when the map shows one area at a time. */
export const nameAreas = (items: PlanItem[]): PlanItem[] => new Set(items.flatMap(({ area }) => area ? [area] : [])).size > 1
  ? items.map(item => item.area ? item : { ...item, area: OTHER }) : items;

/** Whether to show the plan by area. Without at least two there is nothing to choose between. */
export const usesAreas = (graph: RouteGraph, choice?: "areas" | "all") =>
  graph.areas.length > 1 && (choice ? choice === "areas" : graph.open.size > AREA_LIMIT);

/**
 * What the user can do next: start `ready`, and see to `waiting`, the most pressing first. `parked` is what they have
 * moved back to To do. `callOf` says which threads ask for something, and which are snoozed.
 */
export function advice({ open }: RouteGraph, callOf: (id: string) => "asks" | "apart" | "" = () => ""): { ready: string[]; waiting: string[]; parked: string[] } {
  const nodes = [...open.values()];
  const waiting = nodes.filter(node => node.state === "review" && callOf(node.id) !== "apart")
    .toSorted((a, b) => Number(callOf(b.id) === "asks") - Number(callOf(a.id) === "asks") || b.holds.length - a.holds.length);
  const parked = nodes.filter(node => node.state === "todo" && node.moved && callOf(node.id) !== "apart").toSorted((a, b) => b.holds.length - a.holds.length);
  return { ready: nodes.filter(node => node.ready && callOf(node.id) !== "apart").map(node => node.id), waiting: waiting.map(node => node.id), parked: parked.map(node => node.id) };
}
