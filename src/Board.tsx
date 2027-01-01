/**
 * The board itself, fed by the native shell's live threads and unsent drafts.
 * Stays mounted but hidden behind conversations and pages, so search, filters, order and scrolling survive.
 */
import { AlarmClock, ChevronsLeft, ChevronsRight, CircleDashed, CircleCheck, CircleDot, CircleFadingArrowUp, LogOut, X } from "lucide-react";
import {
  startTransition, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type UIEvent,
} from "react";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { Link, useRouter } from "@tanstack/react-router";
import { SidebarThreadUndoNotice } from "../components/sidebar/SidebarThreadUndoNotice";
import { SettingsGroup } from "../components/settings/SettingsGroup";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { SidebarInset, SidebarMenu, useSidebarMobile } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { Button } from "../components/ui/button";
import { openCommandPalette } from "../commandPaletteBus";
import { requestWorkspaceFocus, workspaceAreaProps } from "../lib/workspaceFocus";
import { useAllEnvironmentShellsBootstrapped } from "../state/entities";
import { useEnvironments } from "../state/environments";
import { useEnvironmentScope } from "../state/session";
import { isElectron } from "../env";
import {
  accept, ahead, arrange, column, enqueue, filters, follow, followUnread, groupOf, land, lanes, loadView, markerAfter, matches,
  moveFor, moveLabel, sameGroup, section, sleepers, titles, VIEW_KEY, type Card, type Filter, type Lane, type Step, type View,
} from "./model";
import { ThreadwallIcon, threadwallHint, readThreadwallSidebar, setThreadwall, useMarkedUnread } from "./Integration";
import { NewThread, PlanThread, Toolbar } from "./Toolbar";
import { ProviderUsage } from "./ProviderUsage";
import { ReviewHeading, SnoozedSection, snoozedLayout } from "./Sections";
import { dragType, focusCard, ThreadCard, useCardFocus, useReturnFocus } from "./ThreadCard";
import { subscribeLocalStorageKey } from "../hooks/useLocalStorage";
import { useStableCallback } from "../hooks/useStableCallback";
import { RouteMap, RoutePicker } from "./RouteMap";
import { useOrchestrators } from "./useRoutes";
import { type BoardCard, useThreadwall, usePermitted } from "./useThreadwall";

const glyph = { todo: CircleDashed, running: CircleFadingArrowUp, review: CircleDot, done: CircleCheck };
const empty = {
  todo: "No threads planned",
  running: "No agents working",
  review: "All caught up",
  done: "Nothing settled yet",
};
const pageSize = 50;
// A single wheel tick can start and finish in one frame. Keep each thumb visible briefly after its last scroll.
const scrollTimers = new WeakMap<Element, number>();
function showScrollbar({ currentTarget }: UIEvent) {
  window.clearTimeout(scrollTimers.get(currentTarget));
  currentTarget.classList.add("kb-scrolling");
  scrollTimers.set(currentTarget, window.setTimeout(() => currentTarget.classList.remove("kb-scrolling"), 500));
}
type Drop = { lane: Lane; before: string | undefined };

function targetAt(event: DragEvent<HTMLElement>, lane: Lane, dragged: Card, list: Card[], limit: number, view: View): Drop {
  const peers = new Set(list.filter(c => c.id !== dragged.id && sameGroup(c, dragged, lane, view)).map(c => c.id));
  for (const el of event.currentTarget.querySelectorAll<HTMLElement>("[data-kb-id]")) {
    const key = el.dataset.kbId!;
    if (!peers.has(key)) continue;
    const rect = el.getBoundingClientRect();
    if (event.clientY < rect.top + rect.height / 2) return { lane, before: key };
  }
  return { lane, before: list.slice(limit).find(c => peers.has(c.id))?.id };
}

/** One inline rename at a time. T3's sidebar does the saving, as its own field is out of sight. */
function useRename(shown: boolean, cards: BoardCard[], focusNext: (id: string) => void) {
  // Holds the cards still, so new activity cannot move or rebuild the field while someone types.
  const [rename, setRename] = useState<{ id: string; title: string; original: string; cards: BoardCard[] } | null>(null);
  const thread = rename && parseScopedThreadKey(rename.id);
  const allowed = useEnvironmentScope(thread?.environmentId ?? null, AuthOrchestrationOperateScope);
  if (rename && !allowed) setRename(null);
  // The field saves when it loses focus, but a hidden one is not told that it has.
  useLayoutEffect(() => {
    const field = document.activeElement;
    if (field instanceof HTMLInputElement && field.closest(shown ? "[data-app-sidebar]" : ".kb-card")) field.blur();
  }, [shown]);
  return {
    rename,
    /** Lets the cards move again without saving. */
    drop: () => setRename(null),
    start: useStableCallback((id: string, title: string) => setRename({ id, title, original: title, cards })),
    type: useStableCallback((title: string) => setRename(current => current && { ...current, title })),
    end: useStableCallback((save: boolean) => {
      if (!rename || !thread) return;
      if (save) readThreadwallSidebar()?.commitRename(thread, rename.title, rename.original);
      // Enter and Escape end it from inside the field. Otherwise focus has already gone elsewhere.
      if (document.activeElement?.matches(".kb-card input")) focusNext(rename.id);
      setRename(null);
    }),
  };
}

type BoardProps = {
  shown: boolean;
  /** The card of the conversation that is open instead. */
  openId: string | null;
  inert: boolean;
};

export function ThreadwallBoard({ shown, openId, inert }: BoardProps) {
  const router = useRouter();
  const { setOpenMobile } = useSidebarMobile();
  const [prefs, setPrefs] = useState(loadView);
  const [filter, choose] = useState<Filter | null>(null);
  const [query, search] = useState("");
  const { cards: live, elsewhere, layout, projects, project, open, create, history } = useThreadwall(prefs.project, query, prefs.layout === "map");
  // Typing in a conversation edits a draft on the hidden board. Let the keystroke paint first.
  const latest = useDeferredValue(live);
  const others = useDeferredValue(elsewhere);
  const focus = useReturnFocus(shown, openId);
  const { board, leave, focusNext } = useCardFocus(shown, focus.last);
  const naming = useRename(shown, latest, focusNext);
  // Settling and un-settling on their way to T3. The card already shows as moved, and only T3's word saves it.
  const [steps, setSteps] = useState<Step[]>([]);
  // The same without waiting for a render, so a move made just as an answer arrives cannot join one that is over.
  const queue = useRef(steps);
  const held = naming.rename?.cards ?? latest;
  const cards = useMemo(() => held.filter(card => !card.snoozedUntil).map(card => ahead(card, steps)), [held, steps]);
  const { environments, isReady } = useEnvironments();
  const loading = !useAllEnvironmentShellsBootstrapped() && !held.length;
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [message, announce] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [limits, setLimits] = useState<Partial<Record<Lane | "snoozed", number>>>({});
  const limitOf = (list: Lane | "snoozed") => limits[list] ?? pageSize;
  const kept = useMemo(() => ({ ...prefs, project }), [prefs, project]);
  const view = useMemo(() => steps.reduce((next, step) => follow(cards, next, step, query), kept),
    [cards, steps, kept, query]);
  const pendingFocus = useRef<string | null>(null);
  const all = useMemo(() => arrange(cards, view, query), [cards, view, query]);
  const subset = (lane: Lane) => filter ? all[lane].filter(card => matches(card, filter)) : all[lane];
  const groups = { todo: subset("todo"), running: subset("running"), review: subset("review"), done: subset("done") };
  const visible = view.focus ? (["running", "review"] as const) : lanes;
  const folded = (lane: Lane) => lane === "todo" ? view.foldTodo : lane === "done" && view.foldDone;
  // Quick filters are about what is awake. A search also finds the rest.
  const asleep = filter || view.focus ? [] : sleepers(held, view, query);
  const searching = !!filter || !!query.trim();
  const foldSeen = view.foldSeen && !searching;
  const foldSnoozed = view.foldSnoozed && !searching;
  const tucked = (card: Card, lane: Lane) => foldSeen && section(card, lane, view) === "seen";
  const listed = { ...groups, review: groups.review.filter(card => !tucked(card, "review")) };
  const shownCards = visible.map(lane => folded(lane) ? [] : listed[lane].slice(0, limitOf(lane)));
  const sleepersShown = !folded("todo") && !foldSnoozed ? asleep.slice(0, limitOf("snoozed")) : [];
  // The card can go while its menu is open, and then no field would ever end its rename.
  if (naming.rename && ![...shownCards.flat(), ...sleepersShown].some(card => card.id === naming.rename?.id)) naming.drop();
  const dragged = usePermitted(drag ? cards.find(c => c.id === drag) : undefined);
  const narrowed = [filter && filters[filter], projects.find(p => p.id === view.project)?.name, query.trim() && `“${query.trim()}”`]
    .filter(Boolean).join(", ");
  const filtered = !!narrowed;
  const clearFilters = () => { search(""); choose(null); change({ project: "" }); };
  const noResults = !history.searching && filtered && !asleep.length && visible.every(lane => !groups[lane].length);

  const orchestrators = useOrchestrators(view.map);
  const boss = orchestrators.find(({ id }) => id === view.mapOf) ?? orchestrators[0];
  const mapped = view.layout === "map" ? boss : undefined;
  // The map shows these where the user has put them, whatever project the columns show. T3 alone decides what is settled.
  const moved = useMemo(() => new Map([...cards, ...others].flatMap(card => {
    const lane = column(card, view);
    return lane !== card.lane && !card.settled && !card.snoozedUntil ? [[card.id, lane] as const] : [];
  })), [cards, others, view]);

  // A narrow window shows the sidebar as a sheet above the page, which must not cover the board.
  useLayoutEffect(() => { if (shown) setOpenMobile(false); }, [shown]);

  useEffect(() => {
    if (pendingFocus.current === null) return;
    const frame = requestAnimationFrame(() => {
      const id = pendingFocus.current;
      pendingFocus.current = null;
      if (id === null) return;
      const button = board.current?.querySelector<HTMLButtonElement>(
        `[data-kb-id="${CSS.escape(id)}"] .kb-open`,
      );
      if (!button) return requestWorkspaceFocus({ area: "threadwall" });
      focusCard(button);
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [prefs, steps]);

  function change(update: Partial<View>, base = saveFailed ? kept : loadView()) {
    const next = { ...base, ...update };
    setPrefs(next);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }

  // Settings writes its switches beside the view. What the device refused earlier lives only here, and joins them.
  const reread = useStableCallback(() => {
    const stored = loadView();
    if (saveFailed) change({ sections: stored.sections, snoozed: stored.snoozed, usage: stored.usage, map: stored.map });
    else setPrefs(stored);
  });
  useEffect(() => subscribeLocalStorageKey(VIEW_KEY, reread), []);

  // A draft has no server-side edit clock. Retire expired overrides on return
  // to the board so a restart cannot revive a placement from before an edit.
  useEffect(() => {
    const stale = cards.filter(card => card.id.startsWith("draft:") && view.placements[card.id]
      && column(card, view) !== view.placements[card.id]?.lane);
    if (!stale.length || saveFailed) return;
    const current = loadView();
    for (const card of stale) {
      if (current.placements[card.id]?.stamp === view.placements[card.id]?.stamp) {
        delete current.placements[card.id];
      }
    }
    change({}, current);
  }, [cards, view, saveFailed]);

  // Marking a thread unread asks for it back, wherever its card had been put.
  const marked = useMarkedUnread();
  useEffect(() => {
    const current = saveFailed ? kept : loadView();
    const waiting = new Set(marked);
    // A mark on a thread whose move has no answer yet waits for that, as it came later and must win.
    const resting = cards.filter(card => !steps.some(step => step.id === card.id));
    const placements = followUnread(resting, current.placements, waiting);
    if (waiting.size < marked.size) useMarkedUnread.setState(waiting, true);
    if (placements !== current.placements) change({ placements }, current);
  }, [cards, marked, steps]);

  /** Saves where a move left the card, once nothing can refuse it any more. */
  function commit(step: Step) {
    const stored = saveFailed ? kept : loadView();
    const base = { ...stored, project };
    const next = accept(cards, base, step, query);
    const card = cards.find(c => c.id === step.id);
    const arrived = !!card && column(card, next) === step.target;
    if (next !== base) {
      change({ placements: next.placements, order: next.order, ranks: next.ranks, sort: next.sort,
        ...(arrived && step.target === "todo" ? { focus: false } : {}) }, stored);
    }
    if (!arrived) return;
    const list = arrange(cards, next, query)[step.target].filter(c => !step.filter || matches(c, step.filter));
    const position = list.findIndex(c => c.id === step.id) + 1;
    announce(`${card.title} moved to ${titles[step.target]}` + (position ? `, position ${position} of ${list.length}` : ""));
  }

  // Rendered together with the record behind it, so the card never flashes back to where it came from.
  const answer = useStableCallback((sent: Step, accepted: boolean) => startTransition(() => {
    // Another move may have redirected or replaced it since.
    const answered = (step: Step) => step.id === sent.id && step.move === sent.move && step.settling === sent.settling;
    const step = queue.current.find(answered);
    queue.current = queue.current.filter(item => item !== step);
    setSteps(queue.current);
    if (accepted && step) commit(step);
  }));

  function place(card: BoardCard, target: Lane, slot?: Step["slot"]) {
    const from = column(card, view);
    const kind = moveFor(card, from, target);
    if (!kind) return;
    const step: Step = { filter, id: card.id, target, move: kind, settling: card.settling,
      // Outside manual order, Settled sorts itself.
      ...(slot && (kind !== "settle" || view.sort === "manual") ? { slot } : {}) };
    const landed = cards.map(c => c.id === card.id ? land(c, kind) : c);
    const next = follow(landed, view, step, query);
    if (kind === "board" && next === view) return;
    const thread = kind === "board" ? null : parseScopedThreadKey(card.id);
    const sidebar = readThreadwallSidebar();
    if (kind !== "board" && !(thread && sidebar?.permits(thread))) return;
    const position = arrange(landed, next, query)[target].filter(c => !filter || matches(c, filter))
      .findIndex(c => c.id === card.id);
    if (position >= limitOf(target)) setLimits({ ...limits, [target]: position + 1 });
    // A card that leaves the columns in view hands focus to its neighbour.
    const at = listed[from].findIndex(c => c.id === card.id);
    const neighbour = listed[from][at + 1] ?? listed[from][at - 1];
    const hidden = folded(target) || (target === "done" && view.focus) || tucked(land(card, kind), target);
    pendingFocus.current = hidden ? neighbour?.id ?? "" : card.id;
    const queued = enqueue(queue.current, card, step);
    if (!queued) return commit(step);
    queue.current = queued;
    setSteps(queued);
    if (kind !== "board" && thread) sidebar?.[kind](thread, accepted => answer(step, accepted));
  }

  const startDrag = useStableCallback((id: string | null) => { setDrag(id); if (!id) setDrop(null); });
  const openCard = useStableCallback(open);
  const placeCard = useStableCallback((id: string, target: Lane, edge?: "top" | "bottom") => {
    const card = cards.find(c => c.id === id);
    if (!card) return;
    const top = edge === "top" ? groups[target].find(c => sameGroup(c, card, target, view))?.id : undefined;
    place(card, target, edge && { before: top });
  });

  const rowProps = { leave, startRename: naming.start, typeName: naming.type, endRename: naming.end, open: openCard, place: placeCard,
    drag: startDrag };
  const renaming = (card: Card) => naming.rename?.id === card.id ? naming.rename.title : null;
  const more = (list: Lane | "snoozed", rest: number) => rest > 0 && <Button variant="ghost-muted" size="sm"
    onClick={() => setLimits({ ...limits, [list]: limitOf(list) + pageSize })}>
    Show {Math.min(pageSize, rest)} more
  </Button>;

  return (
    <SidebarInset {...workspaceAreaProps("threadwall", 1, "Threadwall")} {...focus.props} hidden={!shown} inert={!shown || inert}
      className="kb-root h-dvh min-h-0 overflow-hidden" data-compact={view.compact}>
      {/* Empty and hidden from the F6 cycle. It only shows the background a theme gives conversations. */}
      {shown && <div aria-hidden className="kb-backdrop" data-workspace-area="conversation" />}
      <WorkspacePageHeader electron={isElectron}>
        {/* The bar and title take a theme's conversation header. The buttons keep its general style. */}
        <div aria-hidden className="kb-bar" data-chat-header />
        <div className="contents" data-chat-header>
          <h2 aria-level={1} dir="ltr" className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <ThreadwallIcon className="size-4 shrink-0" /><span className="kb-name truncate">Threadwall</span>
          </h2>
        </div>
        {/* T3 offers Undo in its sidebar, which the board hides. */}
        <SidebarMenu className="kb-undo"><SidebarThreadUndoNotice /></SidebarMenu>
        <div className="ml-auto flex min-w-0 items-center gap-2 [-webkit-app-region:no-drag]" data-workspace-titlebar-controls>
          {shown && !inert && view.usage && <ProviderUsage cards={cards} view={view} />}
          <NewThread create={create} current={view.project} projects={projects} />
          <SharedTooltipTrigger label={threadwallHint("Return to T3 Code")} side="bottom" render={
            <Button variant="outline" size="sm" onClick={() => setThreadwall(router, false)} />
          }><LogOut aria-hidden /><span className="kb-exit-label">Exit Threadwall</span></SharedTooltipTrigger>
        </div>
      </WorkspacePageHeader>
      <Toolbar picker={mapped && <RoutePicker orchestrators={orchestrators} current={mapped} choose={mapOf => change({ mapOf })} />}
        turn={boss && (() => change(mapped ? { layout: "columns" } : { layout: "map", mapOf: boss.id }))} {...{ projects, view, change, query, search, filter, choose, openId, narrowed }} clear={clearFilters} active={shown && !inert && !drag && !naming.rename}
        cards={visible.flatMap(lane => all[lane])} review={groups.review} open={id => {
          const position = groups.review.findIndex(card => card.id === id);
          if (position >= limitOf("review")) setLimits({ ...limits, review: position + 1 });
          openCard(id);
        }} />
      {!projects.length && !cards.length && isReady && !loading && <div className="kb-notice">
        {environments.length
          ? <>Add or show a project to start a thread.
            <Button variant="outline" size="compact" onClick={() => openCommandPalette({ open: "add-project" })}>Add project</Button></>
          : <>No computer connected.
            <Button variant="outline" size="compact" render={<Link to="/settings/connections" />}>Open Environments</Button></>}
      </div>}
      <span role="status" className="sr-only">{message}</span>
      {history.searching && <p className="kb-notice" role="status">Searching older titles…</p>}
      {history.searchFailed && <p className="kb-notice" role="status">Older titles unavailable. Showing local matches.</p>}
      {saveFailed && <p role="alert" className="kb-notice">Could not save board changes. They last until T3 Code reloads.</p>}
      {!mapped && (view.focus || noResults) && <div className="kb-notice">
        {view.focus && <Button variant="ghost" size="compact" onClick={() => change({ focus: false })}>
          Working and review only <X />
        </Button>}
        {noResults && <><span>No matching threads</span>
          <Button variant="outline" size="compact" onClick={clearFilters}>
            Clear filters
          </Button></>}
      </div>}
      {mapped && <RouteMap key={mapped.id} orchestrator={mapped} shown={shown} moved={moved} open={openCard} />}
      <div ref={board} className="kb-board" hidden={!!mapped} onScroll={showScrollbar} data-focus={view.focus}
        data-fold-todo={view.foldTodo} data-fold-done={view.foldDone}>
        {visible.map((lane, index) => {
          const Icon = glyph[lane];
          const list = listed[lane];
          const drawn = shownCards[index]!;
          const collapsed = folded(lane);
          const Collapse = (lane === "todo") !== collapsed ? ChevronsLeft : ChevronsRight;
          const groupKey = (c: Card) => groupOf(c, lane, view);
          const peersByGroup = new Map<string, Card[]>();
          for (const card of list) {
            const key = groupKey(card);
            const peers = peersByGroup.get(key);
            if (peers) peers.push(card);
            else peersByGroup.set(key, [card]);
          }
          const limit = limitOf(lane);
          const plan = lane === "todo" && !loading &&
            <PlanThread {...{ projects, create, cards }} current={view.project} />;
          const kind = dragged && moveFor(dragged, column(dragged, view), lane);
          const landed = dragged && kind && land(dragged, kind);
          const active = drop?.lane === lane && !!landed;
          const tucks = !!landed && tucked(landed, lane);
          // Settled sorts itself outside manual order, so there a drop has no position to show. Nor has a folded section.
          const slotted = !collapsed && !tucks && active && (kind !== "settle" || view.sort === "manual");
          const groupEnd = landed && slotted ? markerAfter(drawn, landed, lane, view, drop?.before) : undefined;
          const partOf = (c: Card | undefined) => c ? section(c, lane, view) : null;
          // Keyed apart from the cards, so a fold or a new first card keeps the button that has focus.
          const heading = (part: ReturnType<typeof partOf>) => part && <ReviewHeading key={"section:" + part} part={part} landing={active && tucks && part === "seen"}
            count={groups[lane].filter(c => partOf(c) === part).length} folded={part === "seen" && foldSeen}
            fold={searching ? undefined : () => change({ foldSeen: !foldSeen })} />;
          return (
            <SettingsGroup key={lane} divided={false} role="region" className="kb-lane" data-lane={lane} aria-label={titles[lane]}
              data-folded={collapsed} data-target={active} data-blocked={!!dragged && !landed}
              onDragOver={event => {
                if (!landed || !event.dataTransfer.types.includes(dragType)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const next = targetAt(event, lane, landed, list, limit, view);
                if (next.lane !== drop?.lane || next.before !== drop?.before) setDrop(next);
              }}
              onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
              }}
              onDrop={event => {
                if (!landed || !event.dataTransfer.types.includes(dragType)) return;
                event.preventDefault();
                place(dragged!, lane, collapsed || tucks ? undefined : { before: targetAt(event, lane, landed, list, limit, view).before });
                startDrag(null);
              }}>
              {/* Themes find T3's section headings by this attribute, and rows with their status colours by the other. */}
              <div data-settings-scroll-target>
                <div><h2>
                  <span className="contents" data-sidebar-row=""><Icon size={16} aria-hidden /></span>
                  <span>{active && kind && kind !== "board" ? moveLabel(kind, lane, lane) : titles[lane]}</span>
                  <span className="kb-count">{groups[lane].length}</span>
                  {lane === "todo" && collapsed && asleep.length > 0 && <span className="kb-count kb-asleep" aria-label={asleep.length + " snoozed"}>
                    <AlarmClock size={12} aria-hidden />{asleep.length}
                  </span>}
                  {(lane === "todo" || lane === "done") && <Button size="icon-xs" variant="ghost-muted"
                    className="kb-fold" aria-label={(collapsed ? "Expand " : "Collapse ") + titles[lane]}
                    aria-expanded={!collapsed} onClick={() => change(lane === "todo"
                      ? { foldTodo: !collapsed } : { foldDone: !collapsed })}>
                    <Collapse aria-hidden />
                  </Button>}
                </h2></div>
              </div>
              {!collapsed && <div className="kb-list" onScroll={showScrollbar} role="list" aria-label={titles[lane] + " threads"}>
                {list.length || (lane === "todo" && filtered && asleep.length) ? plan : <div className="kb-empty">
                  <span>{active ? "Drop here" : loading ? "Loading threads…" : filtered ? "No matches" : empty[lane]}</span>
                  {plan}
                </div>}
                {[...drawn.flatMap((card, at) => {
                  const peers = peersByGroup.get(groupKey(card))!;
                  const starts = partOf(card) !== partOf(drawn[at - 1]);
                  return [
                    starts && heading(partOf(card)),
                    view.byProject && (starts || card.projectId !== drawn[at - 1]?.projectId) &&
                      <h3 key={"group:" + card.id} className="kb-group" role="presentation" dir="auto">{card.project}</h3>,
                    <ThreadCard key={card.id} {...{ card, lane, layout }} {...rowProps} dragging={card.id === drag}
                      before={slotted && drop?.before === card.id} grouped={peers.length !== list.length}
                      first={card === peers[0]} last={card === peers.at(-1)} renaming={renaming(card)} />,
                    groupEnd === card.id && <div key="marker" className="kb-marker" />,
                  ];
                }),
                // All its cards are folded away, so none of them brought the heading.
                groups[lane].length > list.length && heading("seen")]}
                {lane === "done" && list.length <= limit && !query.trim() && history.remaining > 0 &&
                  <Button variant="ghost-muted" size="sm" disabled={history.loading} onClick={history.more}>
                    {history.loading ? "Loading…" : history.failed ? "Retry loading" : "Load older threads"}
                  </Button>}
                {more(lane, list.length - drawn.length)}
                {lane === "todo" && <SnoozedSection cards={asleep} folded={foldSnoozed}
                  fold={searching ? undefined : () => change({ foldSnoozed: !foldSnoozed })}>
                  {sleepersShown.map(card => <ThreadCard key={card.id} {...{ card, lane }} {...rowProps} layout={snoozedLayout}
                    dragging={false} before={false} grouped={false} first last renaming={renaming(card)} />)}
                  {more("snoozed", asleep.length - sleepersShown.length)}
                </SnoozedSection>}
              </div>}
            </SettingsGroup>
          );
        })}
      </div>
    </SidebarInset>
  );
}
