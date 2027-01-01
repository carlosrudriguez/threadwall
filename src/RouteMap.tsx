/**
 * The map page: one orchestrator's plan as cards from left to right, with the critical route as its first row.
 * Draws what routeGraph.ts and mapLayout.ts work out from the live plan. It opens threads, and never changes or sends
 * anything. Words carry every state, as colour alone must not.
 */
import { Check, ChevronDown, MessageSquare, Route } from "lucide-react";
import { Fragment, useMemo, useState, type KeyboardEvent } from "react";
import { Button } from "../components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { AreaOverview } from "./AreaOverview";
import { CARD, columnAt, layoutMap, MAP, type MapCard, type MapLayout, type MapLine } from "./mapLayout";
import { advice, usesAreas, type RouteGraph, type RouteNode, type WorkState } from "./routeGraph";
import { sayRefused } from "./OrchestratorToggle";
import { askAgain, chooseMapView, useMapView, useOrchestratorMarks, type MapView } from "./orchestrators";
import { useRoute, type Orchestrator, type RouteState, type RouteThread } from "./useRoutes";

type Threads = ReadonlyMap<string, RouteThread>;
/** What is selected, and everything ahead of it and behind it. */
type Chain = { ids: string[]; up: Set<string>; down: Set<string> };

const counted = { settled: "settled", working: "working", review: "review", todo: "to do", missing: "not found", unknown: "not checked" } satisfies Record<WorkState, string>;
const states = Object.keys(counted) as WorkState[];
const unique = (ids: string[]) => [...new Set(ids)];
/** "2 threads", or "1 step" for work without a thread. A mixture is "items". */
function counting(ids: string[], threads: Threads) {
  const own = ids.filter(id => threads.get(id)?.key).length;
  return `${ids.length} ${own === 0 ? "step" : own === ids.length ? "thread" : "item"}${ids.length > 1 ? "s" : ""}`;
}
const heading = (step: number) => step === 0 ? "Now" : step === 1 ? "Next" : "Step " + (step + 1);

export function RoutePicker({ orchestrators, current, choose }: {
  orchestrators: Orchestrator[]; current: Orchestrator; choose: (id: string) => void;
}) {
  return (
    <Menu>
      <MenuTrigger render={<Button data-slot="button" variant="outline" size="sm" />} className="kb-map-picker" aria-label={"Orchestrator, " + current.title}>
        <Route aria-hidden /><span className="truncate" dir="auto">{current.title}</span><ChevronDown aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start" className="max-w-96">
        {orchestrators.map(({ id, title, project, settled }) => <MenuItem key={id} onClick={() => choose(id)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate" dir="auto">{title}</span>
            <span className="kb-map-note block truncate" dir="auto">{project}{settled && " · Settled"}</span>
          </span>
          {id === current.id && <Check />}
        </MenuItem>)}
      </MenuPopup>
    </Menu>
  );
}

/** "A, B and C", or the first three of more than four. Each name keeps its own writing direction. */
function Names({ ids, threads }: { ids: string[]; threads: Threads }) {
  const shown = ids.length > 4 ? ids.slice(0, 3) : ids;
  const rest = ids.length - shown.length;
  return <>{shown.map((id, at) => <Fragment key={id}>
    {at > 0 && (at === shown.length - 1 && !rest ? " and " : ", ")}<bdi>{threads.get(id)?.title}</bdi>
  </Fragment>)}{rest > 0 && ` and ${rest} more`}</>;
}

/** What to do next, or what the selected card waits for and holds up. */
function Reading({ graph, threads, chain }: { graph: RouteGraph; threads: Threads; chain: Chain | null }) {
  if (chain) {
    const nodes = chain.ids.map(id => graph.open.get(id)!);
    const many = nodes.length > 1;
    const waits = unique(nodes.flatMap(node => node.waits));
    const cleared = unique(nodes.flatMap(node => node.after)).filter(id => !graph.open.has(id)).length;
    return <>
      {many && `These ${counting(chain.ids, threads)} (`}<Names ids={chain.ids} threads={threads} />{many && ")"}
      {waits.length ? <>{many ? " wait for " : " waits for "}<Names ids={waits} threads={threads} />.</> : many ? " are not waiting for anything." : " is not waiting for anything."}
      {cleared > 0 && (cleared > 1 ? ` ${cleared} earlier items are settled.` : " 1 earlier item is settled.")}
      {chain.down.size ? <> Holds up {chain.down.size}: <Names ids={[...chain.down]} threads={threads} />.</> : " Nothing comes after."}
    </>;
  }
  if (graph.loop.length) {
    return <>These items wait for each other: <Names ids={graph.loop} threads={threads} />. There is no critical route until the plan is fixed.</>;
  }
  if (!graph.open.size) return graph.settled.length ? "Everything in this plan is settled." : "The plan has no items yet.";
  const { ready, review } = advice(graph);
  return <>
    {ready.length ? `${counting(ready, threads)} can start now.` : "Nothing else can start yet."}
    {review && <> Review <bdi>{threads.get(review)?.title}</bdi> first: it holds up {graph.open.get(review)!.holds.length}.</>}
  </>;
}

/** Words for a card. A guest from another area says which one, and a step without a thread says so. */
function wordsFor({ ids, guest }: MapCard, graph: RouteGraph, threads: Threads) {
  const node = graph.open.get(ids[0]!)!;
  const thread = threads.get(node.id);
  const state = node.state !== "todo" ? (thread?.status ?? "") + (node.early ? " · started early" : "")
    : (node.ready ? thread?.key ? "Ready to start" : "Ready" : `Waits for ${node.waits.length}`) + (thread?.key ? "" : " · no thread");
  const stack = ids.length > 1;
  return { node, name: guest && stack ? `${node.area}: ${ids.length} items` : thread?.title ?? node.title,
    more: stack && !guest ? ` + ${ids.length - 1} more` : "", state: (guest && !stack ? node.area + " · " : "") + state + (thread?.snoozed ? " · snoozed" : "") };
}

type CardProps = {
  card: MapCard; graph: RouteGraph; threads: Threads; chain: Chain | null;
  pick: (ids: string[] | null) => void; open: (card: string) => void;
};
/** Its place is set by the map, and by the page for work without connections. */
function RouteCard({ card, graph, threads, chain, pick, open, placed }: CardProps & { placed?: boolean }) {
  const { ids } = card;
  const { node, name, more, state } = wordsFor(card, graph, threads);
  const picked = chain?.ids.includes(node.id) ?? false;
  const keys = unique(ids.flatMap(id => threads.get(id)?.key ?? []));
  const lit = picked || ids.some(id => chain?.up.has(id) || chain?.down.has(id));
  const label = [name + more, keys.length > 0 && (keys.length > 1 ? "threads" : "thread"), state, node.critical && "on the critical route", node.state !== "todo" && node.waits.length > 0 && `waits for ${node.waits.length}`,
    node.holds.length > 0 && `holds up ${node.holds.length}`].filter(Boolean).join(", ");
  return (
    <button type="button" className="kb-map-card" aria-pressed={picked} aria-label={label} title={[...ids.map(id => threads.get(id)?.title), state].join("\n")}
      style={placed ? { left: card.x, top: card.y, width: CARD.width, height: CARD.height } : undefined}
      data-map-key={card.key} data-thread={keys.length > 0} data-state={node.state} data-ready={node.ready} data-critical={node.critical} data-guest={card.guest}
      data-stack={ids.length > 1} data-lit={lit || undefined}
      // The second click of a double click must not undo the first.
      onClick={event => { if (event.detail < 2) pick(picked ? null : ids); }}
      onDoubleClick={() => { if (keys.length === 1) { pick(ids); open(keys[0]!); } }}
      onKeyDown={event => {
        if (event.key !== "Enter" || !picked || keys.length !== 1 || event.nativeEvent.isComposing) return;
        event.preventDefault();
        open(keys[0]!);
      }}>
      <span className="kb-map-name" dir="auto">{keys.length > 0 && <MessageSquare aria-hidden />}{name}{more}</span>
      <span className="kb-map-state">{state}</span>
    </button>
  );
}

/** Whether a line is part of the way to the selected card, or from it. */
const lights = ({ links }: MapLine, { ids, up, down }: Chain, cards: ReadonlyMap<string, MapCard>) => links.some(({ from, to }) => {
  const among = (key: string, set: { has: (id: string) => boolean }) => cards.get(key)!.ids.some(id => set.has(id));
  const own = new Set(ids);
  return among(from, up) && (among(to, own) || among(to, up)) || among(to, down) && (among(from, own) || among(from, down));
});

/** Arrow keys go to the next card of the column, or to the nearest one in the next column. */
function navigate(event: KeyboardEvent<HTMLElement>, cards: MapCard[]) {
  const { key, target } = event;
  if (!key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(target instanceof HTMLElement)) return;
  const from = cards.find(card => card.key === target.dataset.mapKey);
  if (!from) return;
  event.preventDefault();
  const way = key === "ArrowUp" || key === "ArrowLeft" ? -1 : 1;
  const vertical = key === "ArrowUp" || key === "ArrowDown";
  const ahead = cards.filter(card => vertical ? card.step === from.step && (card.y - from.y) * way > 0 : card.step === from.step + way);
  const next = ahead.toSorted((a, b) => Math.abs(a.y - from.y) - Math.abs(b.y - from.y))[0];
  const button = next && event.currentTarget.querySelector<HTMLElement>(`[data-map-key="${CSS.escape(next.key)}"]`);
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function Stage({ layout, ...rest }: Omit<CardProps, "card"> & { layout: MapLayout }) {
  const { graph, threads, chain } = rest;
  const { cards, lines, steps, width, height } = layout;
  const byKey = new Map(cards.map(card => [card.key, card]));
  const done = new Set(graph.settled.map(item => item.id));
  const first = graph.route.length ? graph.open.get(graph.route[0]!) : undefined;
  const cleared = first?.after.some(id => done.has(id));
  return (
    <div className="kb-map-scroll" tabIndex={0} role="region" aria-label="Route map">
      <div className="kb-map-stage" style={{ width, height }} data-focus={!!chain} onKeyDown={event => navigate(event, cards)}>
        {graph.route.length > 0 && <div className="kb-map-band" style={{ height: MAP.top + CARD.height }}>
          <strong>Critical route · {graph.route.length} left</strong>{graph.ties > 1 && ` · one of ${graph.ties > 9 ? "several" : graph.ties} equally long`}
        </div>}
        {Array.from({ length: steps }, (_, step) => <div key={step} className="kb-map-head" style={{ left: columnAt(step) }}>{heading(step)}</div>)}
        <svg width={width} height={height} aria-hidden>
          {cleared && <path className="kb-map-line" data-critical data-cleared d={`M${MAP.rail},${MAP.top + CARD.height / 2} H${columnAt(0)}`} />}
          {lines.map(line => <g key={line.path} className="kb-map-link" data-critical={line.critical || undefined} data-far={line.far || undefined}
            data-lit={chain && lights(line, chain, byKey) || undefined}>
            <path className="kb-map-line" data-critical={line.critical || undefined} d={line.path} />
            {line.arrow && <path className="kb-map-tip" d={`M${line.arrow[0] - 6},${line.arrow[1] - 5} l7,5 l-7,5 Z`} />}
          </g>)}
        </svg>
        {done.size > 0 && <div className="kb-map-rail" style={{ top: MAP.top, width: MAP.rail, height: CARD.height }}>
          <strong>{done.size}</strong><span>settled</span>
        </div>}
        {cards.map(card => <RouteCard key={card.key} {...rest} card={card} placed />)}
      </div>
    </div>
  );
}

/** Opens the thread of the selected card, or one of several that share it. */
function OpenThread({ ids, threads, open }: { ids: string[]; threads: Threads; open: (card: string) => void }) {
  const found = new Map(ids.flatMap(id => { const { key, title } = threads.get(id) ?? {}; return key ? [[key, title] as const] : []; }));
  if (!found.size) return null;
  if (found.size === 1) return <Button variant="outline" size="compact" onClick={() => open([...found.keys()][0]!)}>Open thread</Button>;
  return <Menu>
    <MenuTrigger render={<Button data-slot="button" variant="outline" size="compact" />}>Open thread<ChevronDown aria-hidden /></MenuTrigger>
    <MenuPopup align="end" className="max-w-96">
      {[...found].map(([key, title]) => <MenuItem key={key} onClick={() => open(key)}><span className="truncate" dir="auto">{title}</span></MenuItem>)}
    </MenuPopup>
  </Menu>;
}

/** What is wrong with the plan, and how to ask for a better one. The request goes with the user's own next message. */
function Notices({ orchestrator, route, open }: { orchestrator: Orchestrator; route: RouteState; open: (card: string) => void }) {
  const { id, marked, working } = orchestrator;
  const { problem, graph, unplanned, ignored } = route;
  const pending = useOrchestratorMarks()[id]?.told === false;
  const lacking = problem !== "none" && graph && unplanned.length > 1 && !working;
  const wrong = problem === "loading" ? graph ? null : "Reading the plan…"
    : problem === "broken" ? graph ? "The newest plan could not be understood, so this shows the last good one."
      : "The plan file could not be understood. Ask the orchestrator to fix it."
    : problem === "unreadable" ? "The plan cannot be read from this computer right now." + (graph ? " This is the last one it gave." : "")
    : problem === "none" && graph ? "The plan file is gone. This is the last plan it held."
    : problem === "none" && marked && !pending ? "No plan yet. The orchestrator writes it before it starts its first thread."
    : null;
  const ask = (label: string) => <Button variant="outline" size="compact"
    onClick={() => { if (!askAgain(id)) sayRefused("Could not ask for a plan"); }}>{label}</Button>;
  // An orchestrator at work may be about to write it.
  const may = !pending && !working;
  return <div className="kb-map-notices" role="status">
    {wrong && <p>{wrong} {may && marked && (problem === "none" || problem === "broken") && ask("Ask for an update")}</p>}
    {problem === "none" && !graph && !marked && <p>This thread is organising others. Turn on Orchestrator to see how they depend on each other. {ask("Turn on Orchestrator")}</p>}
    {ignored > 0 && graph && <p>{ignored} {ignored > 1 ? "parts" : "part"} of the plan could not be used.</p>}
    {lacking && may && <p>{unplanned.length} threads are not in the plan yet. {problem === null && ask("Ask for an update")}</p>}
    {pending && <p>The Route plan goes with your next message. <Button variant="outline" size="compact" onClick={() => open(id)}>Open thread</Button></p>}
  </div>;
}

export function RouteMap({ orchestrator, shown, open }: { orchestrator: Orchestrator; shown: boolean; open: (card: string) => void }) {
  const route = useRoute(orchestrator, shown);
  const { graph, threads } = route;
  const [choice, pick] = useState<string[] | null>(null);
  const chosen = useMapView(orchestrator.id);
  // Decided once, when the map opens. Crossing the limit later must not change the view under the reader.
  const [mode, setMode] = useState<{ byArea: boolean; area: string | undefined } | null>(null);
  const first = graph && (graph.open.get(graph.route[0] ?? "")?.area ?? graph.areas[0]);
  if (graph && !mode) setMode({ byArea: usesAreas(graph, chosen), area: first ?? undefined });
  const areas = graph?.areas ?? [];
  const area = !graph || !mode?.byArea || areas.length < 2 ? undefined
    : mode.area && areas.includes(mode.area) ? mode.area : areas[0];
  const turn = (view: MapView) => {
    pick(null);
    setMode({ byArea: view === "areas", area: first ?? undefined });
    if (!chooseMapView(orchestrator.id, view)) sayRefused("Could not keep this view");
  };
  const layout = useMemo(() => graph && layoutMap(graph, area), [graph, area]);
  const loose = graph?.loose.filter(id => area === undefined || graph.open.get(id)!.area === area) ?? [];
  const ids = graph && choice?.filter(id => graph.open.has(id));
  const chain: Chain | null = graph && ids?.length ? { ids, up: new Set(ids.flatMap(id => graph.open.get(id)!.before)),
    down: new Set(ids.flatMap(id => graph.open.get(id)!.holds)) } : null;
  const counts = new Map(states.map(state => [state, state === "settled" ? graph?.settled.length ?? 0
    : [...graph?.open.values() ?? []].filter((node: RouteNode) => node.state === state).length]));
  const all = [...graph?.open.keys() ?? [], ...graph?.settled.map(item => item.id) ?? []];
  const steps = [...graph?.open.values() ?? [], ...graph?.settled ?? []].filter(item => !item.thread).length;
  const owned = unique(all.flatMap(id => threads.get(id)?.key ?? [])).length;
  const kinds = [owned && `${owned} ${owned > 1 ? "threads" : "thread"}`, steps && `${steps} ${steps > 1 ? "steps" : "step"}`].filter(Boolean).join(" and ");
  const present = states.filter(state => counts.get(state));
  const cards = { graph: graph!, threads, chain, pick, open };
  /** The button that does this goes with the selection, so focus moves to the card that had it. */
  const release = (from: HTMLElement) => {
    from.closest(".kb-map")?.querySelector<HTMLElement>('.kb-map-card[aria-pressed="true"]')?.focus({ preventScroll: true });
    pick(null);
  };
  return (
    <section className="kb-map" aria-label={"Route map, " + orchestrator.title} onKeyDown={event => {
      if (event.key !== "Escape" || !chain || !event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      release(event.currentTarget);
    }}>
      <div className="kb-map-boss">
        <div><strong dir="auto">{orchestrator.title}</strong><Button variant="ghost-muted" size="compact" onClick={() => open(orchestrator.id)}>Open orchestrator</Button></div>
        {graph && present.length > 0 && <>
          <p className="kb-map-note">{kinds && kinds + ": "}{present.map(state => `${counts.get(state)} ${counted[state]}`).join(" · ")}</p>
          <div className="kb-map-meter" aria-hidden>{present.map(state => <i key={state} data-state={state} style={{ flexGrow: counts.get(state) }} />)}</div>
        </>}
      </div>
      <Notices {...{ orchestrator, route, open }} />
      {graph && layout && <>
        <div className="kb-map-read">
          <p aria-live="polite"><Reading {...{ graph, threads, chain }} /></p>
          {chain && <><OpenThread ids={chain.ids} {...{ threads, open }} />
            <Button variant="ghost-muted" size="compact" onClick={event => release(event.currentTarget)}>Show all</Button></>}
          {areas.length > 1 && <div className="kb-map-modes" role="group" aria-label="Show the plan">
            {(["areas", "all"] as const).map(view => {
              const on = (area !== undefined) === (view === "areas");
              return <Button key={view} variant={on ? "outline" : "ghost-muted"} size="compact" aria-pressed={on} onClick={() => turn(view)}>
                {view === "areas" ? "By area" : "Whole plan"}
              </Button>;
            })}
          </div>}
        </div>
        <div className="kb-map-body">
          {area !== undefined && <AreaOverview {...{ graph, area }} choose={next => { pick(null); setMode({ byArea: true, area: next }); }} />}
          {layout.cards.length > 0 && <Stage {...cards} layout={layout} />}
          {loose.length > 0 && <div className="kb-map-loose" data-focus={!!chain}>
            <h3>No connection recorded</h3>
            <div>{loose.map(id => <RouteCard key={id} {...cards}
              card={{ key: id, ids: [id], step: 0, x: 0, y: 0, critical: false, guest: false }} />)}</div>
          </div>}
          {graph.settled.length > 0 && <details className="kb-map-done">
            <summary>{graph.settled.length} settled</summary>
            <ul>{graph.settled.map(({ id, title }) => {
              const thread = threads.get(id);
              return <li key={id}>{thread?.key ? <button type="button" dir="auto" onClick={() => open(thread.key!)}><MessageSquare aria-hidden />{thread.title}</button>
                : <span dir="auto">{thread?.title ?? title}</span>}</li>;
            })}</ul>
          </details>}
        </div>
      </>}
    </section>
  );
}
