/**
 * One board card, drawn from the pieces of T3's own sidebar row: its icons, badges, status, layout and hover card.
 * The sidebar's menus and rename act on it through Integration, and the "…" menu only moves it between columns.
 */
import {
  ArrowDownToLine, ArrowUpToLine, Ellipsis, MoveRight, Route, SquarePenIcon, Undo2,
} from "lucide-react";
import {
  Fragment, memo, use, useSyncExternalStore, useLayoutEffect, useRef, useState, type FocusEvent, type HTMLAttributes, type KeyboardEvent, type MouseEvent,
  type ReactNode, type Ref,
} from "react";
import { secondTick, toServerClock } from "@t3tools/client-runtime/clock";
import { useOwnerWindow } from "../lib/ownerWindow";
import { visibleClock } from "../lib/visibleClock";
import { shallow } from "zustand/shallow";
import { ProjectFavicon } from "../components/ProjectFavicon";
import { SidebarDraftRow } from "../components/sidebar/SidebarDraftBlock";
import type { SidebarRowLayout } from "../components/sidebar/sidebarRowLayout";
import { draftPenClassName, SidebarThreadRow, type ThreadwallRowPieces } from "../components/sidebar/SidebarThreadRow";
import { ThreadHoverCardTrigger } from "../components/ThreadHoverCard";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/menu";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "../contextMenuSource";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useStableCallback } from "../hooks/useStableCallback";
import { requestWorkspaceFocus } from "../lib/workspaceFocus";
import { ThreadwallViewContext, readThreadwallSidebar } from "./Integration";
import { duration, lanes, moveFor, moveLabel, resetText, titles, type Lane } from "./model";
import { useIsOrchestrator } from "./orchestrators";
import { WakeClock, WakeNote } from "./Sections";
import { usePermitted, type BoardCard } from "./useThreadwall";

type Props = {
  card: BoardCard;
  lane: Lane;
  layout: SidebarRowLayout;
  dragging: boolean;
  /** The dragged card would land above this one. */
  before: boolean;
  grouped: boolean;
  first: boolean;
  last: boolean;
  /** The title as typed so far, or null while the card is not being renamed. */
  renaming: string | null;
  open: (id: string) => void;
  place: (id: string, target: Lane, edge?: "top" | "bottom") => void;
  drag: (id: string | null) => void;
  startRename: (id: string, title: string) => void;
  typeName: (title: string) => void;
  endRename: (save: boolean) => void;
  /** Runs just before the card's element goes, while it can still hold focus. */
  leave: (id: string, node: HTMLElement) => void;
};

/** What a card shows, from T3's thread row or draft row. */
type Face = Pick<ThreadwallRowPieces, "label" | "titleLine" | "top" | "slot" | "middle" | "bottom" | "onContextMenu"> &
  Partial<Pick<ThreadwallRowPieces, "rowRef" | "isBusy" | "hoverCard" | "prefetch" | "onKeyDown">> & {
    cues: { text: string; icon?: ReactNode; strong?: boolean; badge?: boolean }[];
    /** Takes the place of everything a full card says below its title. */
    note?: ReactNode;
  };

/** Marks a dragged card, so the board never takes a link, text or file for one. */
export const dragType = "application/x-threadwall";
const LINES = ["top", "middle", "bottom"] as const;
const nothing = () => {};
const idleClock = () => nothing;
const never = () => false;
let quiet = false;

/** Focuses a card from code, which must not open its hover card as the Tab key does. */
export function focusCard(button: HTMLElement | null | undefined) {
  quiet = true;
  button?.focus({ preventScroll: true });
  quiet = false;
}

/** Puts keyboard focus back when the board returns: on the conversation's card, else where it was. */
export function useReturnFocus(shown: boolean, openId: string | null) {
  const root = useRef<HTMLElement>(null);
  const left = useRef(!shown);
  const opened = useRef<string | null>(null);
  const last = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!shown) {
      left.current = true;
      opened.current = openId ?? opened.current;
      return;
    }
    if (!left.current) return;
    left.current = false;
    const id = opened.current;
    opened.current = null;
    if (document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')) return;
    const card = id && root.current?.querySelector<HTMLElement>(`[data-kb-id="${CSS.escape(id)}"]`);
    // The map hides the columns, and a hidden card takes no focus.
    if (card && card.checkVisibility() && !card.contains(last.current)) {
      // Opened from the sidebar or a link, so its card may be scrolled out of sight.
      card.scrollIntoView({ block: "nearest", inline: "nearest" });
      focusCard(card.querySelector<HTMLElement>(".kb-open"));
    } else if (last.current?.isConnected) focusCard(last.current);
    else requestWorkspaceFocus({ area: "threadwall" });
  }, [shown, openId]);
  const props = {
    ref: root,
    onFocusCapture: (event: FocusEvent<HTMLElement>) => {
      // React also reports focus in menus the board opened elsewhere in the page.
      if (event.currentTarget.contains(event.target)) last.current = event.target;
    },
  };
  return { props, last };
}

/** Arrow keys belong only to the card itself. Badges, text fields and menus keep their own keys. */
function navigate(event: KeyboardEvent<HTMLButtonElement>) {
  if (!event.key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.nativeEvent.isComposing || event.defaultPrevented) return;
  const button = event.currentTarget;
  const lane = button.closest(".kb-lane");
  const board = lane?.closest(".kb-board");
  if (!board || !lane) return;
  const lists = [...board.querySelectorAll(".kb-lane")].filter(node => node.querySelector(".kb-open"));
  const row = [...lane.querySelectorAll(".kb-open")].indexOf(button);
  const column = lists.indexOf(lane);
  const step = event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1;
  const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
  const list = lists[vertical ? column : column + step]?.querySelectorAll<HTMLElement>(".kb-open");
  const target = list?.[vertical ? row + step : Math.min(row, list.length - 1)];
  event.preventDefault();
  if (!target) return;
  focusCard(target);
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Keeps keyboard focus on the board when the card that holds it moves to another column or goes away. */
export function useCardFocus(shown: boolean, last: { readonly current: HTMLElement | null }) {
  const heirs = useRef<string[] | null>(null);
  const board = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ids = heirs.current;
    heirs.current = null;
    if (!ids || !shown) return;
    const buttons = ids.map(id => board.current?.querySelector<HTMLElement>(`[data-kb-id="${CSS.escape(id)}"] .kb-open`));
    const next = buttons.find(Boolean);
    if (next) focusCard(next);
    else requestWorkspaceFocus({ area: "threadwall" });
  });
  const leave = useStableCallback((id: string, node: HTMLElement) => {
    const active = document.activeElement;
    // A closed menu or dialog can leave focus nowhere, so ask which card had it last.
    if (!node.contains(active === document.body ? last.current : active)) return;
    const peers = [...node.parentElement?.querySelectorAll<HTMLElement>("[data-kb-id]") ?? []];
    const at = peers.indexOf(node);
    heirs.current = [id, ...[...peers.slice(at + 1), ...peers.slice(0, at).reverse()].map(peer => peer.dataset.kbId!)];
  });
  return { board, leave, focusNext: (id: string) => { heirs.current = [id]; } };
}

function same(a: Props, b: Props) {
  const flat = ({ card, ...rest }: Props) => ({ ...card, ...card.thread, ...card.draft, ...rest, draft: null });
  return shallow(flat(a), flat(b));
}

/** Renders again only when something the card shows has changed, as T3's rows do. */
export const ThreadCard = memo(function ThreadCard(props: Props) {
  const { card, dragging, renaming, drag, leave } = props;
  const article = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = article.current;
    return () => { if (node) leave(card.id, node); };
  }, [card.id, leave]);
  return (
    <article ref={article} role="listitem" draggable={renaming === null && !card.snoozedUntil} className="kb-card" data-kb-id={card.id}
      data-thread-item={card.thread && card.id} data-snoozed={!!card.snoozedUntil}
      data-priority={card.urgent ? "urgent" : "normal"} data-dragging={dragging} data-before={props.before}
      onDragStart={event => {
        event.dataTransfer.setData(dragType, "move");
        event.dataTransfer.effectAllowed = "move";
        // A live update can take this element away before the drag ends, and React would then not hear of it.
        event.currentTarget.addEventListener("dragend", () => drag(null), { once: true });
        drag(card.id);
      }}>
      {card.thread && <ThreadFace {...props} row={card.thread} />}
      {card.draft && <DraftFace {...props} row={card.draft} />}
    </article>
  );
}, same);

function ThreadFace({ row, ...props }: Props & { row: NonNullable<BoardCard["thread"]> }) {
  const { card, renaming, startRename } = props;
  const orchestrates = useIsOrchestrator(card.id);
  const draw = (pieces: ThreadwallRowPieces) => {
    if (card.snoozedUntil) {
      const status = pieces.statusLabel ?? (pieces.draftIndicator ? "Unsent reply" : null);
      return <CardBody {...props} face={{ ...pieces, label: pieces.label + ", Snoozed", cues: [], middle: null, bottom: null,
        slot: <WakeClock until={card.snoozedUntil} />,
        note: <WakeNote until={card.snoozedUntil} wakes={card.wakes} project={row.projectDisplayName ?? card.project} status={status} /> }} />;
    }
    const cues = movedCue(props);
    if (card.explains ?? pieces.statusLabel === null) cues.push({ text: card.status, strong: !!card.urgent });
    // T3 puts other statuses before Woke, which is still why the card is up for review.
    if (card.wokeAt && !pieces.showsWoke) cues.push({ text: "Woke", strong: true });
    if (pieces.draftIndicator) cues.push({ text: "Unsent reply", icon: pieces.draftIndicator, strong: true });
    if (orchestrates) cues.push(orchestratorCue);
    return <CardBody {...props} face={{ ...pieces, cues }} />;
  };
  return (
    <SidebarThreadRow {...row} board={draw} layout={props.layout} variant="card"
      variantAction={card.settled ? "unsettle" : "settle"}
      isPinned={!!card.pinned} isRenaming={renaming !== null} renamingTitle={renaming ?? ""}
      onStartRename={(_, title) => startRename(card.id, title)} onRenameTitleChange={props.typeName}
      onCommitRename={() => props.endRename(true)} onCancelRename={() => props.endRename(false)}
      onContextMenu={(thread, at, source) =>
        readThreadwallSidebar()?.openThreadMenu(thread, at, source, title => startRename(card.id, title))}
      onUnpin={thread => readThreadwallSidebar()?.unpin(thread)} onThreadActivate={() => props.open(card.id)}
      // The sidebar's own hover controls, selection, sorting and open row have no place on a card.
      settlementSupported={false} snoozeSupported={false} dropVerb={null} dragOverPinned={false} sweepAction={null}
      snoozedUntil={null} jumpLabel={null} timestampFormat="locale" isActive={false} isRouteThread={false}
      readOpensPullRequestsInRightPanel={never} onThreadClick={nothing} onSettle={nothing} onUnsettle={nothing}
      onActionSweepStart={nothing} onSnooze={nothing} onUnsnooze={nothing} onAcknowledgeWoke={nothing} />
  );
}

function DraftFace({ row, ...props }: Props & { row: NonNullable<BoardCard["draft"]> }) {
  const orchestrates = useIsOrchestrator(props.card.id);
  const draw = ({ label, preview }: { label: string; preview: string }) => (
    <CardBody {...props} face={{
      label,
      cues: [...movedCue(props), ...(orchestrates ? [orchestratorCue] : [])],
      titleLine: "middle",
      top: <>
        <SquarePenIcon aria-hidden className={draftPenClassName} />
        {row.project && <ProjectFavicon project={row.project} fallbackProjects={row.projectIconFallbacks}
          className="size-4 shrink-0" />}
        <span className="min-w-0 truncate text-xs text-secondary-label" dir="auto">{row.projectDisplayName}</span>
      </>,
      slot: null,
      middle: <span className="kb-title" dir="auto">{preview}</span>,
      bottom: null,
      onContextMenu: event => {
        event.preventDefault();
        readThreadwallSidebar()?.openDraftMenu(row.draftId, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
      },
    }} />
  );
  return <SidebarDraftRow {...row} board={draw} isActive={false} jumpLabel={null} cardHeight=""
    onNavigate={nothing} onDiscard={nothing} onContextMenu={nothing} onFileDrop={nothing} />;
}

/** Why a card is outside its own column. A settled one is there only because it was marked unread. */
const movedCue = ({ card, lane }: Props): Face["cues"] =>
  card.lane === lane ? [] : [{ text: card.settled ? titles.done : `Moved from ${titles[card.lane]}` }];

/** Its Orchestrator option in the prompt box is on. */
const orchestratorCue: Face["cues"][number] = { text: "Orchestrator", icon: <Route aria-hidden className="size-3" />, badge: true };

/** Only active clocks tick, and only while the board is on screen. */
function Elapsed({ card, resets }: { card: BoardCard; resets: number | undefined }) {
  const { shown } = use(ThreadwallViewContext);
  const { started, finished, requested } = card;
  const live = shown === "board" && (finished === undefined || resets !== undefined);
  const clock = visibleClock(secondTick, useOwnerWindow());
  const tick = useSyncExternalStore(live ? clock.subscribe : idleClock, clock.getSnapshot, clock.getSnapshot);
  const now = card.thread ? toServerClock(card.thread.thread.environmentId, tick) : tick;
  const run = started !== undefined && duration(started, finished ?? now);
  const wait = requested !== undefined && duration(requested, now);
  if (!run && !wait && resets === undefined) return null;
  return <div className="kb-elapsed">
    {run && <span>{finished !== undefined ? "Ran" : "Elapsed"} {run}</span>}
    {wait && <span>Awaiting you {wait}</span>}
    {resets !== undefined && <span>{resetText(resets, now, card.resumes)}</span>}
  </div>;
}

function CardBody({ card, renaming, dragging, open, face, ...props }: Props & { face: Face }) {
  const [menuOpen, setMenuOpen] = useState(false);
  // A settled thread has been put away, so nobody waits for its limit.
  const resets = props.lane === "done" ? undefined : card.resets;
  // The press that ends a rename by leaving its field must not also open the card.
  const pressed = useRef(false);
  const click = (event: MouseEvent) => {
    const target = event.target as Element;
    if (renaming !== null || (pressed.current && event.detail > 0)) return;
    // T3's badges are their own controls, and React also reports clicks in the popups they open.
    if (!event.currentTarget.contains(target) || target.closest("a, input, button:not(.kb-open)")) return;
    open(card.id);
  };
  const keys = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Enter held down after a rename must not open the card.
    if (event.repeat && event.key === "Enter") event.preventDefault();
    navigate(event);
    openContextMenuFromKeyboard(event);
    if (event.key === "F2") face.onKeyDown?.(event);
  };
  return (
    <HoverCard ref={face.rowRef} content={face.hoverCard} disabled={renaming !== null || dragging || menuOpen}
      className="kb-face" data-sidebar-row={card.id} onClick={click}
      onPointerEnter={face.prefetch?.onPointerEnter} onPointerLeave={face.prefetch?.onPointerLeave}
      onPointerDown={event => {
        pressed.current = renaming !== null;
        face.prefetch?.onPointerDown?.();
      }}
      onContextMenu={event => {
        const target = event.target as Element;
        // A text field keeps the system's own menu.
        if (event.currentTarget.contains(target) && !target.closest("input")) face.onContextMenu(event);
      }}>
      <button type="button" data-sidebar-row={card.id} aria-busy={face.isBusy || undefined}
        className="kb-open outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-label={[face.label, ...face.cues.map(cue => cue.text)].join(", ")}
        onKeyDown={keys} onFocus={event => {
          // Ends the event for React alone, as T3's focus history listens for it on the document.
          if (quiet) event.isPropagationStopped = () => true;
        }} />
      <div className="kb-lines">
        {LINES.map(line => <Fragment key={line}>
          {(line === "top" || face[line] !== null) && <div className="kb-line" data-line={line}>
            {line === "top" ? <><div className="kb-lead">{face.top}</div><span className="kb-slot">{face.slot}</span></>
              : face[line]}
          </div>}
          {line === face.titleLine && (face.note ?? <>
            {!!face.cues.length && <div className="kb-cues" aria-hidden>
              {face.cues.map(({ text, icon, strong, badge }) => badge
                ? <Badge key={text} className="kb-cue" size="sm" variant="outline">{icon}{text}</Badge>
                : <span key={text} className="kb-cue" data-strong={!!strong}>{icon}{text}</span>)}
            </div>}
            {(card.started !== undefined || card.requested !== undefined || resets !== undefined) &&
              <Elapsed card={card} resets={resets} />}
            {card.progress && <p className="kb-progress" dir="auto">
              {card.progressLabel && card.progressLabel + " · "}{card.progress}
            </p>}
            {!card.progress && card.detail && card.detail !== card.title && <p className="kb-detail" dir="auto">{card.detail}</p>}
          </>)}
        </Fragment>)}
      </div>
      {/* A drop or a move cannot say when a snooze should end. T3's own menu can. */}
      {!card.snoozedUntil && <MoveMenu {...props} card={card} onOpenChange={setMenuOpen} />}
    </HoverCard>
  );
}

/**
 * T3's hover card for as long as the board is what the window shows, so it never outlives it.
 * A small window has no room beside a card, where it would cover the next one and take its clicks.
 */
function HoverCard({ content, disabled, children, ...props }: Omit<HTMLAttributes<HTMLDivElement>, "content"> & {
  ref: Ref<HTMLDivElement> | undefined; content: ReactNode; disabled: boolean; "data-sidebar-row": string;
}) {
  const { shown, modalOpen } = use(ThreadwallViewContext);
  const narrow = useMediaQuery("max-md");
  if (!content) return <div {...props}>{children}</div>;
  return <ThreadHoverCardTrigger card={content} disabled={disabled || narrow || shown !== "board" || modalOpen}
    holdPositionOnExit render={<div {...props} />}>{children}</ThreadHoverCardTrigger>;
}

function MoveMenu({ card, lane, place, first, last, grouped, onOpenChange }:
  Pick<Props, "card" | "lane" | "place" | "first" | "last" | "grouped"> & { onOpenChange: (open: boolean) => void }) {
  const permitted = usePermitted(card);
  const actions = lanes.filter(target => target !== lane && moveFor(permitted, lane, target));
  if (first && last && !actions.length) return null;
  return (
    <Menu onOpenChange={onOpenChange}>
      <MenuTrigger render={<Button data-slot="button" variant="ghost-muted" size="icon-xs" />}
        className="kb-more" aria-label={"Organise " + card.title}>
        <Ellipsis aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        {actions.map(target =>
          <MenuItem key={target} onClick={() => place(card.id, target)}>
            {target === card.lane ? <Undo2 /> : <MoveRight />}
            {moveLabel(moveFor(permitted, lane, target)!, target, card.lane)}
          </MenuItem>)}
        {!!actions.length && (!first || !last) && <MenuSeparator />}
        {!first && <MenuItem onClick={() => place(card.id, lane, "top")}><ArrowUpToLine />Move to top{grouped && " of group"}</MenuItem>}
        {!last && <MenuItem onClick={() => place(card.id, lane, "bottom")}><ArrowDownToLine />Move to bottom{grouped && " of group"}</MenuItem>}
      </MenuPopup>
    </Menu>
  );
}
