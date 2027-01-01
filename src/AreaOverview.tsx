/**
 * A large plan at a glance: one row for each area, with a dot for each unfinished item in the column of its step.
 * Draws from the same graph as the map below it. Choosing a row shows that area there.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { type RouteGraph, type RouteNode, type WorkState } from "./routeGraph";

/** What each state is called where items are counted. */
export const counted = { settled: "settled", working: "working", review: "review", todo: "to do", missing: "not found", unknown: "not checked" } satisfies Record<WorkState, string>;
export const states = Object.keys(counted) as WorkState[];

/** The names of the areas take more room where there is some. */
const namesIn = (width: number) => Math.max(128, Math.min(256, width * 0.2));
const DOT = 11;
const ROW = { least: 26, room: 9, gap: 2, top: 20 };

/** The width on screen. A conversation in front of the map hides it, which must not fold the dots together. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new ResizeObserver(() => { if (node.clientWidth) setWidth(node.clientWidth); });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

/** What a column is called, here and on the map itself. */
export const heading = (step: number) => step === 0 ? "Now" : step === 1 ? "Next" : String(step + 1);

/** Where each row and dot goes. Dots of one area and step form a block, as wide as the column allows. */
function place(graph: RouteGraph, width: number) {
  const nodes = [...graph.open.values()];
  const steps = nodes.reduce((most, node) => Math.max(most, node.step), 0) + 1;
  const names = namesIn(width);
  const column = (width - names - 4) / steps;
  const across = Math.max(1, Math.floor((column - 6) / DOT));
  const dots = new Map<string, { node: RouteNode; x: number; y: number }>();
  let top = ROW.top;
  const rows = graph.areas.map(area => {
    const cells = new Map<number, RouteNode[]>();
    for (const node of nodes) if (node.area === area) cells.set(node.step, [...cells.get(node.step) ?? [], node]);
    const lines = (cell: RouteNode[]) => Math.ceil(cell.length / across);
    const height = Math.max(ROW.least, [...cells.values()].reduce((most, cell) => Math.max(most, lines(cell)), 1) * DOT + ROW.room);
    for (const [step, cell] of cells) cell.forEach((node, at) => dots.set(node.id, { node, x: names + step * column + 5 + at % across * DOT,
      y: top + height / 2 + (Math.floor(at / across) - (lines(cell) - 1) / 2) * DOT }));
    const row = { area, top, height };
    top += height + ROW.gap;
    return row;
  });
  return { rows, dots, steps, names, column, height: top };
}

export function AreaOverview({ graph, area, choose }: { graph: RouteGraph; area: string; choose: (area: string) => void }) {
  const { ref, width } = useWidth();
  const { rows, dots, steps, names, column, height } = place(graph, width);
  const count = (of: string, state: WorkState) => state === "settled" ? graph.settled.filter(item => item.area === of).length
    : [...graph.open.values()].filter(node => node.area === of && node.state === state).length;
  const line = (from: string, to: string) => {
    const [a, b] = [dots.get(from)!, dots.get(to)!];
    const bend = Math.min(24, (b.x - a.x) / 2);
    return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`;
  };
  // Of the links between areas, only those of the area on the map. All of them would hide the dots.
  const across = [...graph.open.values()].flatMap(node => node.links.filter(id => (node.area === area) !== (graph.open.get(id)!.area === area))
    .map(id => [id, node.id] as const));
  // Every number where there is room for it, otherwise each fifth. The second one also needs room after “Now”.
  const marks = Array.from({ length: steps }, (_, step) => step).filter(step => !step || column >= (step > 1 ? 18 : 34) || step % 5 === 4 && column >= 4);
  return (
    <div ref={ref} className="kb-areas" role="group" aria-label="Areas" style={{ height }}>
      {width > 0 && <>
        {marks.map(step => <span key={step} className="kb-map-head" aria-hidden style={{ left: names + step * column }}>{heading(step)}</span>)}
        {rows.map(row => {
          const total = count(row.area, "settled") + [...graph.open.values()].filter(node => node.area === row.area).length;
          const ready = [...graph.open.values()].filter(node => node.area === row.area && node.ready).length;
          const words = states.map(state => [count(row.area, state), state] as const).filter(([some, state]) => some || state === "settled")
            .map(([some, state]) => `${some} ${counted[state]}` + (state === "todo" && ready ? ` (${ready} ready)` : ""));
          return <button key={row.area} type="button" className="kb-area" aria-pressed={row.area === area} aria-label={`${row.area}, ${total} ${total > 1 ? "items" : "item"}, ${words.join(", ")}`}
            title={row.area + "\n" + words.join(" · ")}
            style={{ top: row.top, height: row.height }} onClick={() => choose(row.area)}>
            <strong className="truncate" dir="auto" style={{ maxWidth: names - 52 }}>{row.area}</strong><span>{count(row.area, "settled")}/{total}</span>
          </button>;
        })}
        <svg width={width} height={height} aria-hidden>
          {across.map(([from, to]) => <path key={from + ">" + to} className="kb-map-line" data-across d={line(from, to)} />)}
          {graph.route.slice(1).map((id, at) => <path key={id} className="kb-map-line" data-critical data-cleared d={line(graph.route[at]!, id)} />)}
          {/* What waits for the user is square, as colour alone must not say so. */}
          {[...dots.values()].map(({ node, x, y }) => {
            const size = node.critical ? 5 : 4;
            const looks = { "data-state": node.state, "data-ready": node.ready, "data-critical": node.critical || undefined };
            return node.state === "review" ? <rect key={node.id} x={x - size} y={y - size} width={2 * size} height={2 * size} {...looks} />
              : <circle key={node.id} cx={x} cy={y} r={size} {...looks} />;
          })}
        </svg>
      </>}
    </div>
  );
}
