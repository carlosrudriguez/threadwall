/**
 * Connects Threadwall to the native shell: enabled preference, current view, sidebar entry, thread menus and shortcuts.
 * Depends on T3's local storage hook, router matches, sidebar components and shortcut dispatcher.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import { useLocation, useMatches, useRouter, type AnyRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { ListFilter, X } from "lucide-react";
import { createContext, useLayoutEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { isCommandPaletteOpen } from "../commandPaletteBus";
import { ESCAPE_LAYER_SELECTOR } from "../components/chat/composerFocusRedirect";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { isAppModalPage } from "../components/sidebar/mainAppLocation";
import { Button } from "../components/ui/button";
import {
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebarMobile, useSidebarVisibility,
} from "../components/ui/sidebar";
import { toastManager } from "../components/ui/toast";
import type { DraftId } from "../composerDraftStore";
import { readLocalStorageValue, useLocalStorage, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import { formatShortcutLabel } from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { useOwnerWindow } from "../lib/ownerWindow";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isMacPlatform } from "../lib/utils";
import { requestWorkspaceFocus } from "../lib/workspaceFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { registerCommands } from "../shortcuts/dispatcher";
import { resolveThreadRouteTarget } from "../threadRoutes";
import "./board.css";
import "./map.css";

const THREADWALL_ENABLED_KEY = "threadwall.enabled.v1";
export const DEFAULT_THREADWALL_ENABLED = true;

/** Mod+Alt+K, which no default T3 keybinding uses. */
const THREADWALL_SHORTCUT = {
  key: "k",
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: true,
  modKey: true,
};

/** Mod+Alt+J, beside it on the keyboard and just as free in T3. Neither types a character. */
const NEXT_THREAD_SHORTCUT = { ...THREADWALL_SHORTCUT, key: "j" };

/** "Threadwall (⌥⌘K)", with the platform's own modifiers. */
export const threadwallHint = (label: string) => `${label} (${formatShortcutLabel(THREADWALL_SHORTCUT)})`;
export const nextThreadHint = (label: string) => `${label} (${formatShortcutLabel(NEXT_THREAD_SHORTCUT)})`;

/** Stacked cards distinguish the board from the nearby chart icon at sidebar size. */
export function ThreadwallIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor"
      strokeWidth={1.125} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <rect x="1.5" y="2.5" width="3" height="5" rx="1" />
      <rect x="1.5" y="9.5" width="3" height="4" rx="1" />
      <rect x="6.5" y="2.5" width="3" height="11" rx="1" />
      <rect x="11.5" y="2.5" width="3" height="7" rx="1" />
    </svg>
  );
}

/** The enabled preference, kept in step across components and tabs. */
export function useThreadwallEnabled() {
  const [enabled] = useLocalStorage(THREADWALL_ENABLED_KEY, DEFAULT_THREADWALL_ENABLED, Schema.Boolean);
  return enabled;
}

export function readThreadwallEnabled() {
  return readLocalStorageValue(THREADWALL_ENABLED_KEY, DEFAULT_THREADWALL_ENABLED, Schema.Boolean);
}

/** Saves the preference. Returns false, leaving the old value in place, when the device refuses it. */
export function saveThreadwallEnabled(next: boolean) {
  writeLocalStorageValue(THREADWALL_ENABLED_KEY, next, DEFAULT_THREADWALL_ENABLED, Schema.Boolean);
  return readThreadwallEnabled() === next;
}

/** Leaves the open page. The board then restores its own focus. */
export function showBoard(router: AnyRouter) {
  void router.navigate({ to: "/" });
}

/** Turns Threadwall on and opens the board, or turns it off and leaves T3 where it is. */
export function setThreadwall(router: AnyRouter, next: boolean) {
  if (readThreadwallEnabled() !== next && !saveThreadwallEnabled(next)) {
    toastManager.add({
      type: "error",
      title: next ? "Could not turn on Threadwall" : "Could not exit Threadwall",
      description: "Could not save this change. Check device storage and try again.",
    });
    return;
  }
  if (!next) return;
  if (router.state.location.pathname !== "/") showBoard(router);
  requestWorkspaceFocus({ area: "threadwall" });
}

type Point = { x: number; y: number };
type SidebarHandlers = {
  /** Every item acts in T3 itself except Rename, which hands the current title to `rename`. */
  openThreadMenu: (
    thread: ScopedThreadRef, at: Point, source: ContextMenuSource, rename: (title: string) => void,
  ) => void;
  openDraftMenu: (draft: DraftId, at: Point, source: ContextMenuSource) => void;
  commitRename: (thread: ScopedThreadRef, title: string, originalTitle: string) => void;
  unpin: (thread: ScopedThreadRef) => void;
  /** What T3's menu asks before Settle and Un-settle. It shows its own notice when the answer is no. */
  permits: (thread: ScopedThreadRef) => boolean;
  /** The menu's own Settle and Un-settle, with their notices and Undo. Both answer once T3 has. */
  settle: (thread: ScopedThreadRef, answer: (accepted: boolean) => void) => void;
  unsettle: (thread: ScopedThreadRef, answer: (accepted: boolean) => void) => void;
};

let sidebarHandlers: SidebarHandlers | null = null;

/** Called by T3's sidebar, which stays mounted behind the board, to lend it the handlers of its rows. */
export function useThreadwallSidebar(handlers: SidebarHandlers) {
  // Renewed on every commit, so the board never runs a handler from an older render.
  useLayoutEffect(() => {
    sidebarHandlers = handlers;
    return () => { if (sidebarHandlers === handlers) sidebarHandlers = null; };
  });
}

/** The handlers as of now. Null only when T3 has no sidebar, as in first-run setup. */
export const readThreadwallSidebar = () => sidebarHandlers;

/** Threads marked unread since the board last looked, from any T3 menu. Their records can arrive before or after. */
export const useMarkedUnread = create<ReadonlySet<string>>()(() => new Set<string>());
export const noteMarkedUnread = (thread: ScopedThreadRef) =>
  useMarkedUnread.setState(marked => new Set(marked).add(scopedThreadKey(thread)), true);

type NextThread = {
  /** Threads that wait in Review, without the open one. */
  waiting: number;
  /** What narrows the board, and with it the count, by name. Empty when it shows every thread. */
  narrowed: string;
  /** Opens the next one in the board's own cycle. */
  open: () => void;
  /** Clears the board's search, project and quick filter. */
  clear: () => void;
};

/** The queue the hidden board lends to the conversation in front of it. Null while none is open. */
export const useNextThread = create<NextThread | null>()(() => null);

/** At the end of the conversation's header, as a filter left on behind it also narrows Next. */
export function ThreadwallFilters() {
  const next = useNextThread();
  // T3's pop-out windows draw this header too, without the count it explains.
  const here = useOwnerWindow() === window;
  if (!here || !next?.narrowed) return null;
  const clear = () => {
    next.clear();
    // This button goes with the filters, so focus moves to the count they changed.
    document.querySelector<HTMLElement>(".kb-onward")?.focus();
  };
  return (
    <SharedTooltipTrigger label={`Threadwall shows only ${next.narrowed}, and Next counts only those. Select to clear.`}
      side="bottom" render={
        <Button className="kb-narrowed" variant="outline" size="sm"
          aria-label={`Clear Threadwall filters: ${next.narrowed}`} onClick={clear} />
      }>
      <ListFilter aria-hidden /><span>{next.narrowed}</span><X aria-hidden />
    </SharedTooltipTrigger>
  );
}

type ThreadwallView = {
  /** What fills the window. "page" is any other T3 page, and "off" is stock T3. */
  shown: "off" | "board" | "thread" | "page";
  /** The board's card for the open conversation. */
  openId: string | null;
  /** Settings or Usage is open over it. */
  modalOpen: boolean;
};

export const ThreadwallViewContext = createContext<ThreadwallView>({ shown: "off", openId: null, modalOpen: false });

/** Reads the view once for the whole shell, so the sidebar and the board always change together. */
export function useThreadwallView(): ThreadwallView {
  const enabled = useThreadwallEnabled();
  const { shownTarget: target, modalOpen } = useShownThreadRouteTarget();
  const atHome = useMatches({ select: matches => matches.at(-1)?.pathname === "/" });
  // A modal keeps the page it opened over, so remember whether that was the board.
  const [away, setAway] = useState(false);
  const nextAway = modalOpen ? away : !target && !atHome;
  if (nextAway !== away) setAway(nextAway);
  const shown = !enabled ? "off" : target ? "thread" : nextAway ? "page" : "board";
  const openId = target && (target.kind === "draft" ? `draft:${target.draftId}` : scopedThreadKey(target.threadRef));
  return useMemo(() => ({ shown, openId, modalOpen }), [shown, openId, modalOpen]);
}

/**
 * Shell attributes while the board fills the window. The sidebar stays mounted but hidden, and T3
 * treats it as collapsed. Its saved width and open state are never written.
 */
export const boardShellProps = {
  "data-threadwall-board": "", "data-sidebar-state": "collapsed",
} as const;

export function ThreadwallSidebarItem() {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const enabled = useThreadwallEnabled();
  const open = () => {
    if (isMobile) setOpenMobile(false);
    setThreadwall(router, true);
  };
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SharedTooltipTrigger
          render={
            <SidebarMenuButton
              aria-label="Threadwall"
              className="data-[active=true]:[&>svg]:text-primary"
              isActive={enabled}
              onClick={open}
            >
              <ThreadwallIcon className="size-4" />
              <span>Threadwall</span>
            </SidebarMenuButton>
          }
          label={threadwallHint("Threadwall")}
          side="top"
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/**
 * The same entry beside T3's sidebar toggle while the sidebar is collapsed, as that sidebar has no icon
 * strip. Conversations opened from the board show Back to Threadwall there instead.
 */
export function ThreadwallCollapsedItem({ shown }: Pick<ThreadwallView, "shown">) {
  const router = useRouter();
  const open = useSidebarVisibility();
  // Wrapped fills the window, and T3 hides its own toggle there.
  const wrapped = useLocation({ select: location => location.pathname === "/wrapped" });
  if (open || wrapped || shown === "board" || shown === "thread") return null;
  return (
    <div className="kb-collapsed max-md:hidden">
      <SharedTooltipTrigger
        render={
          <Button
            aria-label="Threadwall"
            className={shown === "page" ? "text-primary" : "text-muted-foreground"}
            onClick={() => setThreadwall(router, true)}
            size="icon-sm"
            variant="ghost"
          >
            <ThreadwallIcon className="size-4 text-current" />
          </Button>
        }
        label={threadwallHint("Threadwall")}
        side="bottom"
      />
    </div>
  );
}

function isModAlt(event: KeyboardEvent, code: "KeyK" | "KeyJ") {
  const isMac = isMacPlatform(navigator.platform);
  return (
    // Option changes `key` on macOS, so match the physical key.
    event.code === code &&
    event.altKey &&
    !event.shiftKey &&
    event.metaKey === isMac &&
    event.ctrlKey === !isMac &&
    // AltGr reports Ctrl+Alt on Windows but types a character.
    !event.getModifierState("AltGraph")
  );
}

function isInsideDialog(target: EventTarget | null) {
  return (
    target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null
  );
}

/** A menu, dialog or picker is open and keeps its keys. */
const isLayerOpen = () =>
  isCommandPaletteOpen() || isModelPickerOpen() || document.querySelector(ESCAPE_LAYER_SELECTOR) !== null;

/** Turns Threadwall on or off from anywhere in the app, yielding to any T3 or custom binding that ran first. */
function registerShortcut(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event.repeat || event.isComposing || !isModAlt(event, "KeyK")) return;
        if (isTerminalFocused() || isPreviewFocused() || isInsideDialog(event.target)) return;
        if (isLayerOpen()) return;
        // Settings has its own switch, and first-run setup has no board to show yet.
        const { pathname } = router.state.location;
        if (isAppModalPage(pathname) || /^\/welcome\/?$/.test(pathname)) return;
        event.preventDefault();
        setThreadwall(router, !readThreadwallEnabled());
      },
    },
  );
}

function isPlainEscape(event: KeyboardEvent) {
  return event.key === "Escape" && !event.repeat && !event.isComposing && event.keyCode !== 229 &&
    !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
}

/** Whether keys that leave the conversation must rest: in a terminal, a tool panel, a side chat or a text field. */
function focusHoldsThread(target: EventTarget | null) {
  if (isTerminalFocused() || isPreviewFocused() || isInsideDialog(target)) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest("[data-side-chat-pane]")) return true;
  // The message editor keeps its text as a draft. Other fields could lose theirs.
  return isEditableFocused(target) && !target.closest('[data-testid="composer-editor"]');
}

/** Escape returns to the board once nothing in the conversation has a use for it. */
function registerEscape(router: AnyRouter): () => void {
  // Menus and dialogs close while the key bubbles, so note on the way down whether one was open.
  let candidate: KeyboardEvent | null = null;
  const stopCapture = registerCommands(
    {},
    {
      capture: true,
      onKeyDown: (event) => {
        candidate = isPlainEscape(event) && !isLayerOpen() && !focusHoldsThread(event.target)
          ? event : null;
        return false;
      },
    },
  );
  const stopObserve = registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event !== candidate || !readThreadwallEnabled()) return;
        const { href } = router.state.location;
        // The chat stops a run or closes Find in a later listener on this same key press.
        window.setTimeout(() => {
          if (event.defaultPrevented || router.state.location.href !== href) return;
          if (resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {})) showBoard(router);
        });
      },
    },
  );
  return () => { stopCapture(); stopObserve(); };
}

/** Goes from the open conversation to the next thread in Review. The message stays behind as a draft. */
function registerNextThread(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        const next = useNextThread.getState();
        if (!next || consumed || event.repeat || event.isComposing || !isModAlt(event, "KeyJ")) return;
        if (focusHoldsThread(event.target) || isLayerOpen() || isAppModalPage(router.state.location.pathname)) return;
        event.preventDefault();
        next.open();
      },
    },
  );
}

export function registerThreadwallCommands(router: AnyRouter): () => void {
  const disposers = [registerShortcut(router), registerEscape(router), registerNextThread(router)];
  return () => { for (const dispose of disposers) dispose(); };
}
