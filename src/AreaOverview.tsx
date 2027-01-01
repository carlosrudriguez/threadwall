/**
 * A large plan at a glance: one row for each area, with a dot for each unfinished item in the column of its step.
 * Draws from the same graph as the map below it. Choosing a row shows that area there.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { type RouteGraph, type RouteNode, type WorkState } from "./routeGraph";

const NAMES = 128;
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

/** Where each row and dot goes. Dots of one area and step form a block, as wide as the column allows. */
function place(graph: RouteGraph, width: number) {
  const nodes = [...graph.open.values()];
  const steps = nodes.reduce((most, node) => Math.max(most, node.step), 0) + 1;
  const column = (width - NAMES - 4) / steps;
  const across = Math.max(1, Math.floor((column - 6) / DOT));
  const dots = new Map<string, { node: RouteNode; x: number; y: number }>();
  let top = ROW.top;
  const rows = graph.areas.map(area => {
    const cells = new Map<number, RouteNode[]>();
    for (const node of nodes) if (node.area === area) cells.set(node.step, [...cells.get(node.step) ?? [], node]);
    const lines = (cell: RouteNode[]) => Math.ceil(cell.length / across);
    const height = Math.max(ROW.least, [...cells.values()].reduce((most, cell) => Math.max(most, lines(cell)), 1) * DOT + ROW.room);
    for (const [step, cell] of cells) cell.forEach((node, at) => dots.set(node.id, { node, x: NAMES + step * column + 5 + at % across * DOT,
      y: top + height / 2 + (Math.floor(at / across) - (lines(cell) - 1) / 2) * DOT }));
    const row = { area, top, height };
    top += height + ROW.gap;
    return row;
  });
  return { rows, dots, steps, column, height: top };
}

export function AreaOverview({ graph, area, choose }: { graph: RouteGraph; area: string; choose: (area: string) => void }) {
  const { ref, width } = useWidth();
  const { rows, dots, steps, column, height } = place(graph, width);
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
  // Every number where there is room for it, otherwise each fifth.
  const marks = Array.from({ length: steps }, (_, step) => step).filter(step => !step || column >= 18 || step % 5 === 4 && column >= 4);
  return (
    <div ref={ref} className="kb-areas" role="group" aria-label="Areas" style={{ height }}>
      {width > 0 && <>
        {marks.map(step => <span key={step} className="kb-map-head" aria-hidden style={{ left: NAMES + step * column }}>{step ? step + 1 : "Now"}</span>)}
        {rows.map(row => {
          const total = count(row.area, "settled") + [...graph.open.values()].filter(node => node.area === row.area).length;
          const words = (["settled", "working", "review"] as const).map(state => [count(row.area, state), state] as const)
            .filter(([some, state]) => some || state === "settled").map(([some, state]) => `${some} ${state}`).join(", ");
          return <button key={row.area} type="button" className="kb-area" aria-pressed={row.area === area} aria-label={`${row.area}, ${total} items, ${words}`}
            style={{ top: row.top, height: row.height }} onClick={() => choose(row.area)}>
            <strong className="truncate" dir="auto">{row.area}</strong><span>{count(row.area, "settled")}/{total}</span>
          </button>;
        })}
        <svg width={width} height={height} aria-hidden>
          {across.map(([from, to]) => <path key={from + ">" + to} className="kb-map-line" data-across d={line(from, to)} />)}
          {graph.route.slice(1).map((id, at) => <path key={id} className="kb-map-line" data-critical data-cleared d={line(graph.route[at]!, id)} />)}
          {[...dots.values()].map(({ node, x, y }) => <circle key={node.id} cx={x} cy={y} r={node.critical ? 5 : 4}
            data-state={node.state} data-ready={node.ready} data-critical={node.critical || undefined} />)}
        </svg>
      </>}
    </div>
  );
}
