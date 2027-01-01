/**
 * The map page: one orchestrator's plan as cards from left to right, with the critical route as its first row.
 * Draws what routeGraph.ts and mapLayout.ts work out from the live plan. It opens threads, and never changes or sends
 * anything. Words carry every state, as colour alone must not.
 */
import { Check, ChevronDown, MessageSquare, Route } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useClientSettings } from "../hooks/useSettings";
import { formatDayAwareTimestamp } from "../timestampFormat";
import { AreaOverview, counted, heading, states } from "./AreaOverview";
import { CARD, columnAt, layoutMap, MAP, type MapCard, type MapLayout, type MapLine } from "./mapLayout";
import type { Lane } from "./model";
import { advice, usesAreas, type RouteGraph, type RouteNode } from "./routeGraph";
import { sayRefused } from "./OrchestratorToggle";
import { askAgain, cancelAsking, chooseMapView, useMapView, useOrchestratorMarks, type MapView } from "./orchestrators";
import { useRoute, type Orchestrator, type RouteState, type RouteThread } from "./useRoutes";

type Threads = ReadonlyMap<string, RouteThread>;
/** What is selected, and everything ahead of it and behind it. */
type Chain = { ids: string[]; up: Set<string>; down: Set<string> };

const unique = (ids: string[]) => [...new Set(ids)];
const some = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
/** "2 threads", or "1 step" for work without a thread. A mixture is "items", and so are parts of one thread. */
function counting(ids: string[], threads: Threads) {
  const own = new Set(ids.flatMap(id => threads.get(id)?.key ?? [])).size;
  return some(ids.length, own === ids.length ? "thread" : ids.some(id => threads.get(id)?.key) ? "item" : "step");
}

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
            <span className="block truncate text-muted-foreground text-xs" dir="auto">{project}{settled && " · Settled"}</span>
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

/** What a thread asks for, in a sentence. Any other word of T3's stands by itself. */
const asks: Record<string, string> = { "Needs approval": "it needs approval", "Needs input": "it needs input", "Needs you": "it has a question", "Guest Request": "it has a guest’s request",
  "Plan Ready": "its plan is ready", Failed: "it failed", Limited: "it reached a usage limit", Offline: "it is offline" };

/** What to do next, or what the selected card waits for and holds up. `find` goes to a card that it names. */
function Reading({ graph, threads, chain, find, old }: { graph: RouteGraph; threads: Threads; chain: Chain | null; find: (id: string) => void; old: boolean }) {
  if (chain) {
    const nodes = chain.ids.map(id => graph.open.get(id)!);
    const many = nodes.length > 1;
    const waits = unique(nodes.flatMap(node => node.waits));
    const cleared = unique(nodes.flatMap(node => node.after)).filter(id => !graph.open.has(id)).length;
    return <>
      {many && `These ${counting(chain.ids, threads)} (`}<Names ids={chain.ids} threads={threads} />{many && ")"}
      {waits.length ? <>{many ? " wait for " : " waits for "}<Names ids={waits} threads={threads} />.</> : many ? " are not waiting for anything." : " is not waiting for anything."}
      {cleared > 0 && (cleared > 1 ? ` ${cleared} earlier items are settled.` : " 1 earlier item is settled.")}
      {chain.down.size ? <> {many ? "They hold up" : "Holds up"} {chain.down.size}: <Names ids={[...chain.down]} threads={threads} />.</> : " Nothing comes after."}
    </>;
  }
  if (graph.loop.length) {
    return <>These items wait for each other: <Names ids={graph.loop} threads={threads} />. There is no critical route until the plan is fixed.</>;
  }
  if (!graph.open.size) return graph.settled.length ? "Everything in this plan is settled." : "The plan has no items yet.";
  const { ready, waiting, parked } = advice(graph, id => threads.get(id)?.snoozed ? "apart" : threads.get(id)?.urgent ? "asks" : "");
  const start = ready.length ? `${counting(ready, threads)} can start now.` : waiting.length ? "" : old ? "By this plan, nothing else can start yet." : "Nothing else can start yet.";
  const nameOf = (id: string) => <button type="button" className="kb-map-find" onClick={() => find(id)}><bdi>{threads.get(id)!.title}</bdi></button>;
  // The user has put it aside, so it comes last, and only if other work waits for it.
  const aside = parked[0];
  const held = aside === undefined ? 0 : graph.open.get(aside)!.holds.length;
  const reminder = held > 0 && <>{nameOf(aside!)} is in To do, where you moved it, and it holds up {held}.</>;
  const top = waiting[0];
  if (top === undefined) return <>{reminder} {start}</>;
  const { status, urgent } = threads.get(top)!;
  const many = new Set(waiting.map(id => threads.get(id)?.key ?? id)).size;
  const holds = graph.open.get(top)!.holds.length;
  const why = [urgent && (asks[status] ?? status), holds > 0 && `it holds up ${holds}`].filter(Boolean).join(" and ");
  const name = nameOf(top);
  return <>{many > 1 ? <>{many} need you. Start with {name}</> : <>{name} {urgent ? "needs you" : "is ready to review"}</>}{why && ": " + why}. {start} {reminder}</>;
}

/** Words for a card. A guest from another area says which one, and a step without a thread says so. */
function wordsFor({ ids, guest }: MapCard, graph: RouteGraph, threads: Threads) {
  const node = graph.open.get(ids[0]!)!;
  const thread = threads.get(node.id);
  const stack = ids.length > 1;
  // A stack shares its state, but each thread at work has its own word for it, and its own links that others imply.
  const status = new Set(ids.map(id => threads.get(id)?.status)).size > 1 ? "Working" : thread?.status ?? "";
  const waits = unique(ids.flatMap(id => graph.open.get(id)!.waits)).length;
  const holds = unique(ids.flatMap(id => graph.open.get(id)!.holds)).length;
  const state = node.state !== "todo" || node.moved ? status + (node.early ? " · started early" : "")
    : (node.ready ? thread?.key ? "Ready to start" : "Ready" : `Waits for ${waits}`) + (thread?.key ? "" : " · no thread");
  return { node, waits, holds, name: guest && stack ? `${node.area}: ${counting(ids, threads)}` : thread?.title ?? node.title,
    more: stack && !guest ? ` + ${ids.length - 1} more` : "", state: state + (thread?.snoozed ? " · snoozed" : "") + (guest && !stack ? " · " + node.area : "") };
}

type CardProps = {
  card: MapCard; graph: RouteGraph; threads: Threads; chain: Chain | null;
  pick: (ids: string[] | null) => void; open: (card: string) => void;
};
/** Its place is set by the map, and by the page for work without connections. */
function RouteCard({ card, graph, threads, chain, pick, open, placed }: CardProps & { placed?: boolean }) {
  const { ids } = card;
  const { node, name, more, state, waits, holds } = wordsFor(card, graph, threads);
  const picked = ids.some(id => chain?.ids.includes(id));
  const keys = unique(ids.flatMap(id => threads.get(id)?.key ?? []));
  const lit = picked || ids.some(id => chain?.up.has(id) || chain?.down.has(id));
  // The name of several threads from another area already counts them as threads.
  const kind = keys.length > 1 ? card.guest && keys.length === ids.length ? "" : "threads" : keys.length > 0 && "thread";
  const label = [name + more, kind, state, node.critical && "on the critical route", (node.state !== "todo" || node.moved) && waits > 0 && `waits for ${waits}`,
    holds > 0 && `holds up ${holds}`].filter(Boolean).join(", ");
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
    <div className="kb-map-stage" style={{ width, height }} data-focus={!!chain} onKeyDown={event => navigate(event, cards)}>
      <div className="kb-map-heads">{Array.from({ length: steps }, (_, step) =>
        <div key={step} className="kb-map-head" style={{ left: columnAt(step) }}>{heading(step)}</div>)}</div>
      {graph.route.length > 0 && <div className="kb-map-band" style={{ height: MAP.top + CARD.height }}>
        <SharedTooltipTrigger label="The longest chain of unfinished items. Each one waits for the one before it." side="top"
          render={<button type="button" className="kb-map-term" />}>Critical route · {graph.route.length} left</SharedTooltipTrigger>{graph.ties > 1 && ` · one of ${graph.ties > 9 ? "several" : graph.ties} equally long`}
      </div>}
      <svg width={width} height={height} aria-hidden>
        {cleared && <path className="kb-map-line" data-critical data-cleared d={`M${MAP.rail},${MAP.top + CARD.height / 2} H${columnAt(0)}`} />}
        {lines.map(line => <g key={line.path} className="kb-map-link" data-critical={line.critical || undefined} data-far={line.far || undefined}
          data-lit={chain && lights(line, chain, byKey) || undefined}>
          <path className="kb-map-line" data-critical={line.critical || undefined} d={line.path} />
          {line.arrow && <path className="kb-map-tip" d={`M${line.arrow[0] - 6},${line.arrow[1] - 5} l7,5 l-7,5 Z`} />}
        </g>)}
      </svg>
      {done.size > 0 && <button type="button" className="kb-map-rail" aria-label={`Show ${done.size} settled`} style={{ top: MAP.top, width: MAP.rail, height: CARD.height }}
        onClick={event => {
          const list = event.currentTarget.closest(".kb-map")?.querySelector<HTMLDetailsElement>(".kb-map-done");
          if (!list) return;
          list.open = true;
          list.scrollIntoView({ block: "nearest" });
          list.querySelector("summary")?.focus({ preventScroll: true });
        }}>
        <strong>{done.size}</strong><span>settled</span>
      </button>}
      {cards.map(card => <RouteCard key={card.key} {...rest} card={card} placed />)}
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

/** In the user's own format, with the day unless it is today. */
function useUpdated(at: number | undefined) {
  const format = useClientSettings(settings => settings.timestampFormat);
  return at === undefined ? "" : formatDayAwareTimestamp(new Date(at).toISOString(), format);
}

/** What is wrong with the plan, and how to ask for a better one. The request goes with the user's own next message. */
function Notices({ orchestrator, route, open }: { orchestrator: Orchestrator; route: RouteState; open: (card: string) => void }) {
  const { id, marked, working } = orchestrator;
  const { problem, graph, unplanned, ignored, age } = route;
  const mark = useOrchestratorMarks()[id];
  const pending = mark?.told === false;
  // Without a plan, an agent that was never asked still needs the instructions.
  const spare = mark?.again || !!graph || problem === "broken";
  const lacking = problem !== "none" && graph && unplanned.length > 1;
  const wrong = problem === "loading" ? graph ? null : "Reading the plan…"
    : problem === "broken" ? graph ? "The newest plan could not be understood, so this shows the last good one."
      : "The plan file could not be understood. Ask the orchestrator to fix it."
    : problem === "unreadable" ? "The plan cannot be read from this computer right now." + (graph ? " This is the last one it gave." : "")
    : problem === "none" && graph ? "The plan file is gone. This is the last plan it held."
    : problem === "none" && marked && !pending ? "No plan yet. The orchestrator writes it before it starts its first thread."
    : null;
  /** The button pressed goes, so focus moves to the one that takes its place, or else to the orchestrator's. */
  const refocus = (button: HTMLElement) => {
    const page = button.closest(".kb-map")!;
    requestAnimationFrame(() => [".kb-map-pending button", ".kb-map-notices button", ".kb-map-boss button"]
      .map(place => page.querySelector<HTMLElement>(place)).find(found => found)?.focus());
  };
  const ask = (label: string) => <Button variant="outline" size="compact" onClick={({ currentTarget }) => {
    if (!askAgain(id)) return sayRefused("Could not ask for a plan");
    refocus(currentTarget);
  }}>{label}</Button>;
  const cancel = <Button variant="ghost-muted" size="compact" onClick={({ currentTarget }) => {
    if (!cancelAsking(id)) return sayRefused("Could not cancel the Route plan");
    refocus(currentTarget);
  }}>Cancel</Button>;
  // An orchestrator at work may be about to write it.
  const may = !pending && !working;
  const old = problem === null && !!graph?.open.size && age;
  const date = useUpdated(route.updated);
  return <div className="kb-map-notices" role="status">
    {wrong && <p>{wrong} {may && (problem === "none" || problem === "broken") && ask(!marked ? "Turn on Orchestrator" : graph || problem === "broken" ? "Ask for an update" : "Ask for a plan")}</p>}
    {problem === "none" && !graph && !marked && <p>This thread is organising others. Turn on Orchestrator to see how they depend on each other. {ask("Turn on Orchestrator")}</p>}
    {ignored > 0 && graph && <p>{ignored} {ignored > 1 ? "parts" : "part"} of the plan could not be used.</p>}
    {old && <p>{old === "behind" ? `The orchestrator has finished more work since it updated this plan at ${date}, so it may be out of date.`
      : "This plan does not say when it was last updated, so it may be out of date."} Steps shown as waiting, such as your decisions, may be ready. {may && ask("Ask for an update")}</p>}
    {lacking && may && <p>{unplanned.length} threads are not in the plan yet. {problem === null && !old && ask("Ask for an update")}</p>}
    {!!graph?.loop.length && !old && !(lacking && may) && problem === null && may && <p>The orchestrator can fix a plan that goes in a circle. {ask("Ask for an update")}</p>}
    {pending && <p className="kb-map-pending">The Route plan goes with your next message. <Button variant="outline" size="compact" onClick={() => open(id)}>Open thread</Button>{spare && cancel}</p>}
  </div>;
}

export function RouteMap({ orchestrator, shown, moved, open }: {
  orchestrator: Orchestrator; shown: boolean; moved: ReadonlyMap<string, Lane>; open: (card: string) => void;
}) {
  const route = useRoute(orchestrator, shown, moved);
  const date = useUpdated(route.updated);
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
  const root = useRef<HTMLElement>(null);
  const sought = useRef(false);
  /** Selects one card and brings it into view, from another area if need be. */
  const find = (id: string) => {
    sought.current = true;
    pick([id]);
    if (area !== undefined) setMode({ byArea: true, area: graph!.open.get(id)!.area });
  };
  useEffect(() => {
    if (!sought.current) return;
    sought.current = false;
    const card = root.current?.querySelector<HTMLElement>('.kb-map-card[aria-pressed="true"]');
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "center", inline: "center" });
  }, [choice]);
  const turn = (view: MapView) => {
    root.current?.querySelector(".kb-map-body")?.scrollTo(0, 0);
    pick(null);
    setMode({ byArea: view === "areas", area: first ?? undefined });
    if (!chooseMapView(orchestrator.id, view)) sayRefused("Could not keep this view");
  };
  // Only what sets one card apart from another lays the map out again, and not every update of a thread.
  const words = JSON.stringify([...graph?.open.values() ?? []].flatMap(({ id, state, moved }) => {
    const { status, snoozed } = threads.get(id)!;
    return state === "review" || moved || snoozed ? [[id, (state === "review" || moved ? status : "") + (snoozed ? " · snoozed" : "")]] : [];
  }));
  const layout = useMemo(() => {
    const own = new Map(JSON.parse(words) as [string, string][]);
    return graph && layoutMap(graph, area, id => own.get(id) ?? "");
  }, [graph, area, words]);
  const loose = graph?.loose.filter(id => area === undefined || graph.open.get(id)!.area === area) ?? [];
  const ids = graph && choice?.filter(id => graph.open.has(id));
  const chain: Chain | null = graph && ids?.length ? { ids, up: new Set(ids.flatMap(id => graph.open.get(id)!.before)),
    down: new Set(ids.flatMap(id => graph.open.get(id)!.holds)) } : null;
  const counts = new Map(states.map(state => [state, state === "settled" ? graph?.settled.length ?? 0
    : [...graph?.open.values() ?? []].filter((node: RouteNode) => node.state === state).length]));
  const items = [...graph?.open.values() ?? [], ...graph?.settled ?? []];
  const inThreads = items.flatMap(item => item.thread ?? []);
  const owned = some(unique(inThreads).length, "thread");
  const steps = items.length > inThreads.length && some(items.length - inThreads.length, "step");
  // The states count items. Threads and steps only add up to those while no thread has several.
  const kinds = unique(inThreads).length < inThreads.length
    ? `${some(items.length, "item")} (${[`${inThreads.length} in ${owned}`, steps].filter(Boolean).join(", ")})`
    : [inThreads.length > 0 && owned, steps].filter(Boolean).join(" and ");
  const present = states.filter(state => counts.get(state));
  const cards = { graph: graph!, threads, chain, pick, open };
  /** The button that does this goes with the selection, so focus moves to the card that had it. */
  const release = () => {
    root.current?.querySelector<HTMLElement>('.kb-map-card[aria-pressed="true"]')?.focus({ preventScroll: true });
    pick(null);
  };
  return (
    <section ref={root} className="kb-map" aria-label={"Route map, " + orchestrator.title} onKeyDown={event => {
      if (event.key !== "Escape" || !chain || !event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      release();
    }}>
      <div className="kb-map-boss">
        <div><strong dir="auto">{orchestrator.title}</strong><Button variant="ghost-muted" size="compact" onClick={() => open(orchestrator.id)}>Open orchestrator</Button></div>
        {graph && present.length > 0 && <>
          <p className="kb-map-note">{kinds && kinds + ": "}{present.map(state => `${counts.get(state)} ${counted[state]}`).join(" · ")}{date && ` · plan updated ${date}`}</p>
          <div className="kb-map-meter" aria-hidden>{present.map(state => <i key={state} data-state={state} style={{ flexGrow: counts.get(state) }} />)}</div>
        </>}
      </div>
      <Notices {...{ orchestrator, route, open }} />
      {graph && layout && <>
        <div className="kb-map-read">
          <p aria-live="polite"><Reading {...{ graph, threads, chain, find }} old={!!route.age} /></p>
          {chain && <><OpenThread ids={chain.ids} {...{ threads, open }} />
            <Button variant="ghost-muted" size="compact" onClick={release}>Show all</Button></>}
          {areas.length > 1 && <div className="kb-map-modes" role="group" aria-label="Show the plan">
            {(["areas", "all"] as const).map(view => {
              const on = (area !== undefined) === (view === "areas");
              return <Button key={view} variant={on ? "outline" : "ghost-muted"} size="compact" aria-pressed={on} onClick={() => turn(view)}>
                {view === "areas" ? "By area" : "Whole plan"}
              </Button>;
            })}
          </div>}
        </div>
        <div className="kb-map-body" tabIndex={0} role="region" aria-label="Route map">
          {area !== undefined && <AreaOverview {...{ graph, area }} choose={next => { pick(null); root.current?.querySelector(".kb-map-body")?.scrollTo({ left: 0 }); setMode({ byArea: true, area: next }); }} />}
          {layout.cards.length > 0 && <Stage {...cards} layout={layout} />}
          {loose.length > 0 && <div className="kb-map-loose" data-focus={!!chain}>
            <h3>Not linked to unfinished work</h3>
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
