/**
 * The board itself, fed by the native shell's live threads and unsent drafts.
 * Stays mounted but hidden behind conversations and pages, so search, filters, order and scrolling survive.
 */
import { ChevronsLeft, ChevronsRight, CircleDashed, CircleCheck, CircleDot, CircleFadingArrowUp, LogOut, X } from "lucide-react";
import {
  Fragment, startTransition, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type UIEvent,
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
  accept, ahead, arrange, column, decode, enqueue, follow, followUnread, land, lanes, markerAfter, matches,
  moveFor, moveLabel, sameGroup, titles, type Card, type Filter, type Lane, type Step, type View,
} from "./model";
import { ThreadwallIcon, threadwallHint, readThreadwallSidebar, setThreadwall, useMarkedUnread } from "./Integration";
import { NewThread, PlanThread, Toolbar } from "./Toolbar";
import { ProviderUsage } from "./ProviderUsage";
import { dragType, focusCard, ThreadCard, useCardFocus, useReturnFocus } from "./ThreadCard";
import { subscribeLocalStorageKey } from "../hooks/useLocalStorage";
import { useStableCallback } from "../hooks/useStableCallback";
import { type BoardCard, useThreadwall, usePermitted } from "./useThreadwall";

const KEY = "threadwall.view.v1";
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
function loadView() {
  try { return decode(localStorage.getItem(KEY)); } catch { return decode(null); }
}

function targetAt(event: DragEvent<HTMLElement>, lane: Lane, dragged: Card, list: Card[], limit: number, view: View): Drop {
  const items = event.currentTarget.querySelectorAll<HTMLElement>("[data-kb-id]");
  for (const el of items) {
    const key = el.dataset.kbId;
    if (!key || key === dragged.id || (view.byProject && el.dataset.project !== dragged.projectId)) continue;
    const urgent = el.dataset.priority === "urgent";
    if (urgent && !dragged.urgent) continue;
    if (!urgent && dragged.urgent) return { lane, before: key };
    const rect = el.getBoundingClientRect();
    if (event.clientY < rect.top + rect.height / 2) return { lane, before: key };
  }
  return { lane, before: list.slice(limit).find(c => sameGroup(c, dragged, view))?.id };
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
  const { cards: live, layout, projects, project, open, create, history } = useThreadwall(prefs.project, query);
  // Typing in a conversation edits a draft on the hidden board. Let the keystroke paint first.
  const latest = useDeferredValue(live);
  const focus = useReturnFocus(shown, openId);
  const { board, leave, focusNext } = useCardFocus(shown, focus.last);
  const naming = useRename(shown, latest, focusNext);
  // Settling and un-settling on their way to T3. The card already shows as moved, and only T3's word saves it.
  const [steps, setSteps] = useState<Step[]>([]);
  // The same without waiting for a render, so a move made just as an answer arrives cannot join one that is over.
  const queue = useRef(steps);
  const held = naming.rename?.cards ?? latest;
  const cards = useMemo(() => held.map(card => ahead(card, steps)), [held, steps]);
  const { environments, isReady } = useEnvironments();
  const loading = !useAllEnvironmentShellsBootstrapped() && !cards.length;
  useEffect(() => subscribeLocalStorageKey(KEY, () => setPrefs(loadView())), []);
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [message, announce] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [limits, setLimits] = useState<Partial<Record<Lane, number>>>({});
  const kept = useMemo(() => ({ ...prefs, project }), [prefs, project]);
  const view = useMemo(() => steps.reduce((next, step) => follow(cards, next, step, query), kept),
    [cards, steps, kept, query]);
  const pendingFocus = useRef<string | null>(null);
  const all = useMemo(() => arrange(cards, view, query), [cards, view, query]);
  const subset = (lane: Lane) => filter ? all[lane].filter(card => matches(card, filter)) : all[lane];
  const groups = { todo: subset("todo"), running: subset("running"), review: subset("review"), done: subset("done") };
  const visible = view.focus ? (["running", "review"] as const) : lanes;
  const folded = (lane: Lane) => lane === "todo" ? view.foldTodo : lane === "done" && view.foldDone;
  const shownCards = visible.map(lane => folded(lane) ? [] : groups[lane].slice(0, limits[lane] ?? pageSize));
  // The card can go while its menu is open, and then no field would ever end its rename.
  if (naming.rename && !shownCards.flat().some(card => card.id === naming.rename?.id)) naming.drop();
  const dragged = usePermitted(drag ? cards.find(c => c.id === drag) : undefined);
  const filtered = !!filter || !!query.trim() || !!view.project;
  const noResults = !history.searching && filtered && visible.every(lane => !groups[lane].length);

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
      localStorage.setItem(KEY, JSON.stringify(next));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }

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
    if (position >= (limits[target] ?? pageSize)) setLimits({ ...limits, [target]: position + 1 });
    // A card that leaves the columns in view hands focus to its neighbour.
    const at = groups[from].findIndex(c => c.id === card.id);
    const neighbour = groups[from][at + 1] ?? groups[from][at - 1];
    pendingFocus.current = folded(target) || (target === "done" && view.focus) ? neighbour?.id ?? "" : card.id;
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
    const top = edge === "top" ? groups[target].find(c => sameGroup(c, card, view))?.id : undefined;
    place(card, target, edge && { before: top });
  });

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
          {shown && !inert && <ProviderUsage cards={cards} view={view} />}
          <NewThread create={create} current={view.project} projects={projects} />
          <SharedTooltipTrigger label={threadwallHint("Return to T3 Code")} side="bottom" render={
            <Button variant="outline" size="sm" onClick={() => setThreadwall(router, false)} />
          }><LogOut aria-hidden /><span className="kb-exit-label">Exit Threadwall</span></SharedTooltipTrigger>
        </div>
      </WorkspacePageHeader>
      <Toolbar {...{ projects, view, change, query, search, filter, choose }} active={shown && !inert && !drag && !naming.rename}
        cards={visible.flatMap(lane => all[lane])} review={groups.review} open={id => {
          const position = groups.review.findIndex(card => card.id === id);
          if (position >= (limits.review ?? pageSize)) setLimits({ ...limits, review: position + 1 });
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
      {(view.focus || noResults) && <div className="kb-notice">
        {view.focus && <Button variant="ghost" size="compact" onClick={() => change({ focus: false })}>
          Working and review only <X />
        </Button>}
        {noResults && <><span>No matching threads</span>
          <Button variant="outline" size="compact" onClick={() => { search(""); choose(null); change({ project: "" }); }}>
            Clear filters
          </Button></>}
      </div>}
      <div ref={board} className="kb-board" onScroll={showScrollbar} data-focus={view.focus}
        data-fold-todo={view.foldTodo} data-fold-done={view.foldDone}>
        {visible.map((lane, index) => {
          const Icon = glyph[lane];
          const list = groups[lane];
          const collapsed = folded(lane);
          const Collapse = (lane === "todo") !== collapsed ? ChevronsLeft : ChevronsRight;
          const groupKey = (c: Card) => (view.byProject ? c.projectId : "") + (c.urgent ? "!" : ".");
          const peersByGroup = new Map<string, Card[]>();
          for (const card of list) {
            const key = groupKey(card);
            const peers = peersByGroup.get(key);
            if (peers) peers.push(card);
            else peersByGroup.set(key, [card]);
          }
          const limit = limits[lane] ?? pageSize;
          const plan = lane === "todo" && !loading &&
            <PlanThread {...{ projects, create, cards }} current={view.project} />;
          const kind = dragged && moveFor(dragged, column(dragged, view), lane);
          const landed = dragged && kind && land(dragged, kind);
          const active = drop?.lane === lane && !!landed;
          // Settled sorts itself outside manual order, so there a drop has no position to show.
          const slotted = !collapsed && active && (kind !== "settle" || view.sort === "manual");
          const groupEnd = landed && slotted ? markerAfter(shownCards[index]!, landed, view, drop?.before) : undefined;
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
                place(dragged!, lane, collapsed ? undefined : { before: targetAt(event, lane, landed, list, limit, view).before });
                startDrag(null);
              }}>
              {/* Themes find T3's section headings by this attribute, and rows with their status colours by the other. */}
              <div data-settings-scroll-target>
                <div><h2>
                  <span className="contents" data-sidebar-row=""><Icon size={16} aria-hidden /></span>
                  <span>{active && kind && kind !== "board" ? moveLabel(kind, lane, lane) : titles[lane]}</span>
                  <span className="kb-count">{list.length}</span>
                  {(lane === "todo" || lane === "done") && <Button size="icon-xs" variant="ghost-muted"
                    className="kb-fold" aria-label={(collapsed ? "Expand " : "Collapse ") + titles[lane]}
                    aria-expanded={!collapsed} onClick={() => change(lane === "todo"
                      ? { foldTodo: !collapsed } : { foldDone: !collapsed })}>
                    <Collapse aria-hidden />
                  </Button>}
                </h2></div>
              </div>
              {!collapsed && <div className="kb-list" onScroll={showScrollbar} role="list" aria-label={titles[lane] + " threads"}>
                {list.length ? plan : <div className="kb-empty">
                  <span>{active ? "Drop here" : loading ? "Loading threads…" : filtered ? "No matches" : empty[lane]}</span>
                  {plan}
                </div>}
                {shownCards[index]!.map((card, at) => {
                  const peers = peersByGroup.get(groupKey(card))!;
                  return <Fragment key={card.id}>
                    {view.byProject && card.projectId !== list[at - 1]?.projectId &&
                      <h3 className="kb-group" role="presentation" dir="auto">{card.project}</h3>}
                    <ThreadCard {...{ card, lane, layout, leave }} dragging={card.id === drag}
                    before={slotted && drop?.before === card.id} grouped={peers.length !== list.length}
                    first={card === peers[0]} last={card === peers.at(-1)}
                    renaming={naming.rename?.id === card.id ? naming.rename.title : null}
                    startRename={naming.start} typeName={naming.type} endRename={naming.end}
                    open={openCard} place={placeCard} drag={startDrag} />
                    {groupEnd === card.id && <div className="kb-marker" />}
                  </Fragment>;
                })}
                {lane === "done" && list.length <= limit && !query.trim() && history.remaining > 0 &&
                  <Button variant="ghost-muted" size="sm" disabled={history.loading} onClick={history.more}>
                    {history.loading ? "Loading…" : history.failed ? "Retry loading" : "Load older threads"}
                  </Button>}
                {list.length > limit && <Button variant="ghost-muted" size="sm"
                  onClick={() => setLimits({ ...limits, [lane]: limit + pageSize })}>
                  Show {Math.min(pageSize, list.length - limit)} more
                </Button>}
              </div>}
            </SettingsGroup>
          );
        })}
      </div>
    </SidebarInset>
  );
}
