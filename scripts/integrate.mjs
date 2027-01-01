/**
 * Wires Threadwall into a T3 Code checkout whose apps/web/src/threadwall already holds this project's src.
 * Depends on Node's fs and path only; every edit needs exactly one source match or nothing is written.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

const WEB_SOURCE = "apps/web/src";
const REQUIRED_FILES = ["Board.tsx", "Home.tsx", "Integration.tsx", "Settings.tsx"].map(
  (name) => `${WEB_SOURCE}/threadwall/${name}`,
);

/** Adds `text` directly after or before the anchor, which stays in place. */
const after = (anchor, text) => ({ find: anchor, replace: `${anchor}${text}` });
const before = (anchor, text) => ({ find: anchor, replace: `${text}${anchor}` });

const EDITS = {
  // Use the same transition-only set as every sidebar row, including promoted drafts.
  "composerDraftStore.ts": [
    before("export function useThreadHasUnsentDraft(", "export function useUnsentThreadKeys() { return useUnsentDraftKeysStore(state => state.keys); }\n\n"),
  ],
  // Sidebar footer entry, on its own row above T3's icons.
  "components/sidebar/SidebarChrome.tsx": [
    after(
      'import { SharedTooltipTrigger } from "../ui/shared-tooltip";\n',
      'import { ThreadwallSidebarItem } from "../../threadwall/Integration";\n',
    ),
    before(
      '      <div className={cn(isElectron && "drag-region")}>\n        <SidebarUtilityMenu />\n',
      "      <ThreadwallSidebarItem />\n",
    ),
  ],
  // Lets a board card arrange a thread row's own pieces, so both always show the same.
  "components/sidebar/SidebarThreadRow.tsx": [
    before(
      "type SidebarThreadRowProps = {\n",
      `/** What Threadwall lays out as a card: a row's live content, without its box. */
export type ThreadwallRowPieces = {
  rowRef: (row: HTMLElement | null) => (() => void) | undefined;
  label: string;
  /** The status in the time's place, or null while that shows a time or Pending. */
  statusLabel: string | null;
  showsWoke: boolean;
  isBusy: boolean;
  hoverCard: ReactNode;
  prefetch: ReturnType<typeof useThreadIntentPrefetch> | typeof NO_INTENT_PREFETCH;
  onContextMenu: (event: ReactMouseEvent) => void;
  onKeyDown: (event: ReactKeyboardEvent) => void;
  draftIndicator: ReactNode;
  titleLine: "top" | "middle" | "bottom";
  top: ReactNode;
  slot: ReactNode;
  middle: ReactNode;
  bottom: ReactNode;
};

`,
    ),
    after(
      "  preview?: boolean | undefined;\n",
      "  /** Draws the row as a Threadwall card instead. */\n  board?: ((row: ThreadwallRowPieces) => ReactNode) | undefined;\n",
    ),
    {
      find: "  const activityTime = <RelativeTimeLabel timestamp={resolveThreadActivityTimestamp(thread)} />;\n",
      replace: `  // A settled row shows when it was settled, and so does its card.
  const showsSettledTime = props.board !== undefined && variantAction === "unsettle";
  const activityTime = (
    <RelativeTimeLabel
      timestamp={
        showsSettledTime
          ? resolveSettledThreadTimestamp(thread)
          : resolveThreadActivityTimestamp(thread)
      }
    />
  );
`,
    },
    after(
      '        "min-w-0 text-start text-sm transition-opacity motion-reduce:transition-none",\n',
      '        props.board && !isRegeneratingTitle && "kb-title",\n',
    ),
    before(
      '  if (variant !== "card") {\n    const outline = variant === "outline";\n',
      `  if (props.board) {
    return props.board({
      rowRef,
      label: accessibility.label,
      statusLabel: pendingSync ? null : (topStatus?.label ?? null),
      showsWoke: isWokeStatus && !pendingSync,
      isBusy: isRegeneratingTitle,
      hoverCard: detailsTooltip,
      prefetch: intentPrefetch,
      onContextMenu: handleContextMenu,
      onKeyDown: handleKeyDown,
      draftIndicator,
      titleLine,
      top: (
        <>
          {renderLine("top", topTokens.slice(0, leadingTopTokens))}
          {pinIndicator}
          {hostPressureIcon}
          {renderLine("top", topTokens.slice(leadingTopTokens))}
        </>
      ),
      slot:
        statusInSlot && statusNode !== null ? statusNode : timeInStatusSlot ? activityTime : null,
      middle: middleFolds ? null : titleLineItems,
      bottom: bottomFolds ? null : renderLine("bottom", tokensFor("bottom")),
    });
  }

`,
    ),
  ],
  // The same for an unsent draft's row.
  "components/sidebar/SidebarDraftBlock.tsx": [
    {
      find: "const SidebarDraftRow = memo(function SidebarDraftRow(props: {\n",
      replace: `export const SidebarDraftRow = memo(function SidebarDraftRow(props: {
  /** Draws the row as a Threadwall card instead. */
  board?: ((row: { label: string; preview: string }) => ReactNode) | undefined;
`,
    },
    after("  type MouseEvent as ReactMouseEvent,\n", "  type ReactNode,\n"),
    before(
      '  return (\n    <li className="list-none py-0.5">\n      <div\n        role="button"\n',
      "  if (props.board) return props.board({ label: accessibility.label, preview });\n",
    ),
  ],
  // The mounted sidebar lends the board its thread menus, rename, settling and lookups.
  "components/Sidebar.tsx": [
    after(
      'import { discardComposerDraft } from "../lib/discardComposerDraft";\n',
      'import { useThreadwallSidebar } from "../threadwall/Integration";\n',
    ),
    before("function useSidebarLookups(", "export "),
    {
      find: `  const commitThreadRename = (threadRef: ScopedThreadRef, title: string) => {
    const originalTitle = renamingOriginalTitleRef.current;
`,
      replace: `  const commitThreadRename = (threadRef: ScopedThreadRef, title: string, boardOriginal?: string) => {
    const originalTitle = boardOriginal ?? renamingOriginalTitleRef.current;
`,
    },
    after("      fromSearch = false,\n", "      renameOnBoard?: (title: string) => void,\n"),
    {
      find: `          searchableThreads.find((candidate) => threadShellKey(candidate) === threadKey);
        if (!thread) return;
`,
      replace: `          (renameOnBoard ? listedThreads : searchableThreads).find(
            (candidate) => threadShellKey(candidate) === threadKey,
          );
        if (!thread) return;
`,
    },
    // The board can show a thread whose row the sidebar has not drawn, so ask the thread itself.
    {
      find: `        const isSettled = settledThreadKeysRef.current.has(threadKey);
        const isSnoozed = snoozedThreadKeysRef.current.has(threadKey);
`,
      replace: `        const isSettled = renameOnBoard
          ? thread.settledOverride === "settled"
          : settledThreadKeysRef.current.has(threadKey);
        const isSnoozed = renameOnBoard
          ? effectiveSnoozed(thread, { now: new Date().toISOString() })
          : snoozedThreadKeysRef.current.has(threadKey);
`,
    },
    {
      find: "                canRename: !fromSearch,\n",
      replace: "                canRename: !fromSearch || renameOnBoard !== undefined,\n",
    },
    {
      find: `            startThreadRename(threadRef, thread.title);
            return;
          case "share-guest":
`,
      replace: `            if (renameOnBoard) renameOnBoard(thread.title);
            else startThreadRename(threadRef, thread.title);
            return;
          case "share-guest":
`,
    },
    // Tells the board whether T3 accepted, also when the same request is already on its way.
    after(
      "    opts: { coSettlingKeys?: ReadonlySet<string> } = {},\n",
      "    answerBoard?: (accepted: boolean) => void,\n",
    ),
    before(
      "      if (settlingThreadKeysRef.current.has(threadKey)) return;\n",
      "      if (settlingThreadKeysRef.current.has(threadKey)) answerBoard?.(false);\n",
    ),
    after(
      "      const result = await settleThread(threadRef);\n",
      '      answerBoard?.(result._tag === "Success");\n',
    ),
    after(
      "  const attemptUnsettle = (threadRef: ScopedThreadRef",
      ", answerBoard?: (accepted: boolean) => void",
    ),
    after(
      "      const result = await unsettleThread(threadRef);\n",
      '      answerBoard?.(result._tag === "Success");\n',
    ),
    after(
      "      handleThreadContextMenu(threadRef, position, source, true),\n  );\n",
      `  useThreadwallSidebar({
    openThreadMenu: (threadRef, position, source, rename) =>
      handleThreadContextMenu(threadRef, position, source, true, rename),
    openDraftMenu: handleDraftContextMenu,
    commitRename: commitThreadRename,
    unpin: attemptUnpin,
    permits: (threadRef) => checkThreadOperations([threadRef], true, messages),
    settle: (threadRef, answerBoard) => attemptSettle(threadRef, {}, answerBoard),
    unsettle: attemptUnsettle,
  });
`,
    ),
  ],
  // Marking a thread unread anywhere ends its manual place on the board, once T3 has accepted it.
  "hooks/useThreadActions.ts": [
    before(
      'import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";\n',
      'import { noteMarkedUnread } from "../threadwall/Integration";\n',
    ),
    {
      find: `        if (result._tag === "Success") return;
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: m(msg("Could not mark thread unread")),
`,
      replace: `        if (result._tag === "Success") {
          noteMarkedUnread(target);
          return;
        }
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: m(msg("Could not mark thread unread")),
`,
    },
    after(
      "    markThreadUnreadLocal(scopedThreadKey(target), thread?.latestRun?.completedAt);\n",
      "    noteMarkedUnread(target);\n",
    ),
  ],
  // The chat layout shows either the board or T3's own content.
  "routes/_chat.tsx": [
    after(
      'import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";\n',
      'import { ThreadwallHome } from "../threadwall/Home";\n',
    ),
    before("      {shownTarget ? (\n", "      <ThreadwallHome>\n"),
    before("      {modalOpen ? <Outlet /> : null}\n", "      </ThreadwallHome>\n"),
  ],
  // A server's startup thread must not replace the board as the first screen.
  "routes/__root.tsx": [
    after(
      'import { isShellLessPage } from "../components/sidebar/mainAppLocation";\n',
      'import { readThreadwallEnabled } from "../threadwall/Integration";\n',
    ),
    {
      find: 'if (readPathname() !== "/") {',
      replace: 'if (readPathname() !== "/" || readThreadwallEnabled()) {',
    },
  ],
  // A conversation says when the board behind it is filtered, just before T3's panel toggles.
  "components/chat/ChatHeader.tsx": [
    after(
      'import { GuestShareIndicator } from "./GuestShareControls";\n',
      'import { ThreadwallFilters } from "../../threadwall/Integration";\n',
    ),
    after(
      "      {isServerThread ? <GuestShareIndicator threadRef={activeThreadRef} /> : null}\n",
      "      <ThreadwallFilters />\n",
    ),
  ],
  // The Orchestrator option. T3 hides and shrinks these blocks from the end, so its own stays last.
  "components/chat/ComposerControlsBar.tsx": [
    after(
      'import { resolveComposerControlsOwnership } from "./composerControlsOwnership";\n',
      'import { OrchestratorToggle } from "../../threadwall/OrchestratorToggle";\nimport { useOrchestratorOffered } from "../../threadwall/orchestrators";\n',
    ),
    {
      find: "  const restingBlockDefs = showModeBlock\n    ? [\n",
      replace: `  const orchestratorOffered = useOrchestratorOffered();
  const orchestratorBlocks = orchestratorOffered
    ? [
        {
          id: "orchestrator",
          content: (
            <OrchestratorToggle
              draftId={draftId}
              threadRef={routeThreadRef}
              size={controlSize}
              multiple={multipleModelSelections !== null}
            />
          ),
        },
      ]
    : [];
  const modeBlocks = showModeBlock
    ? [
`,
    },
    before(
      "  // Its own element, so typing (which rebuilds the controls around it) leaves it cached.\n",
      "  const restingBlockDefs = [...orchestratorBlocks, ...modeBlocks];\n",
    ),
  ],
  // Its instructions go with the next message, and count as given once the server has that.
  "components/chat/useComposerSend.ts": [
    after(
      'import { useOrchestrationCommand } from "../../state/use-orchestration-command";\n',
      'import { routePlanFor, routePlanSent, withRoutePlan } from "../../threadwall/orchestrators";\n',
    ),
    {
      find: `    const buildOutgoingMessageContext = (attachmentIds: ReadonlyArray<string>) =>
      buildMessageContext({
`,
      replace: `    const promptBox = { draftId, threadRef: scopeThreadRef(environmentId, threadIdForSend) };
    // T3 refuses feedback on an approval that carries context, so the plan waits for the next message.
    const routePlan =
      approvalFeedbackTarget !== undefined
        ? null
        : routePlanFor({
            ...promptBox,
            text: messageTextForSend,
            multiple: multipleModelSelections !== null,
          });
    const buildOutgoingMessageContext = (attachmentIds: ReadonlyArray<string>) =>
      withRoutePlan(buildMessageContext({
`,
    },
    {
      find: `          attachmentId: attachmentIds[index] ?? attachment.id,
        })),
      });
    const outgoingMessageContext`,
      replace: `          attachmentId: attachmentIds[index] ?? attachment.id,
        })),
      }), routePlan);
    const outgoingMessageContext`,
    },
    {
      find: `      effort: ctxSelectedPromptEffort,
      text: messageTextForSend || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT,
`,
      replace: `      effort: ctxSelectedPromptEffort,
      text: (messageTextForSend || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT) + (routePlan?.text ?? ""),
`,
    },
    after("        turnStartSucceeded = true;\n", "        routePlanSent(routePlan, promptBox);\n"),
  ],
  // T3 would call a kind it does not know unavailable.
  "components/chat/UserMessageContextChips.tsx": [
    before(
      'import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";\n',
      'import { RoutePlanChip } from "../../threadwall/OrchestratorToggle";\nimport { ROUTE_PLAN_KIND } from "../../threadwall/plan";\n',
    ),
    before(
      "  return userMessageContextPresentationRegistry.render(props.reference.kind, props.record, {\n",
      "  if (props.reference.kind === ROUTE_PLAN_KIND) return <RoutePlanChip label={props.reference.label} />;\n",
    ),
  ],
  // Threadwall's page in Settings, after Appearance. Everything on it belongs to this device.
  "components/settings/SettingsSidebarNav.tsx": [
    after(
      'import { mcpFailuresByEnvironmentAtom } from "../../state/presentation";\n',
      'import { ThreadwallIcon } from "../../threadwall/Integration";\n',
    ),
    after('  "/settings/appearance": PaletteIcon,\n', '  "/settings/threadwall": ThreadwallIcon,\n'),
  ],
  "components/settings/SettingsScopeSentence.tsx": [
    after('  "/settings/appearance",\n', '  "/settings/threadwall",\n'),
  ],
  // Its place in the menu, and the search entries that also supply each row's title and anchor.
  "components/settings/settingsSearch.ts": [
    after('  | "/settings/appearance"\n', '  | "/settings/threadwall"\n'),
    after('  "/settings/appearance": msg("Appearance"),\n', '  "/settings/threadwall": msg("Threadwall"),\n'),
    after('      "/settings/appearance",\n', '      "/settings/threadwall",\n'),
    after('  "/settings/appearance": null,\n', '  "/settings/threadwall": null,\n'),
    before(
      '  {\n    id: "project-order",\n',
      `  {
    id: "threadwall",
    title: msg("Threadwall"),
    to: "/settings/threadwall",
    searchTerms: [msg("threadwall kanban board columns cards threads home main screen sidebar show hide")],
  },
  {
    id: "threadwall-sections",
    title: msg("Review sections"),
    to: "/settings/threadwall",
    searchTerms: [msg("threadwall board review headings group needs you new seen")],
  },
  {
    id: "threadwall-snoozed",
    title: msg("Snoozed threads"),
    to: "/settings/threadwall",
    searchTerms: [msg("threadwall board to do snooze wake show hide")],
  },
  {
    id: "threadwall-usage",
    title: msg("Provider usage"),
    to: "/settings/threadwall",
    searchTerms: [msg("threadwall board rings limits allowance remaining show hide")],
  },
  {
    id: "threadwall-map",
    title: msg("Route map"),
    to: "/settings/threadwall",
    searchTerms: [msg("threadwall board orchestrator threads dependencies critical route plan show hide")],
  },
`,
    ),
  ],
  // Command palette actions.
  "components/CommandPalette.tsx": [
    after(
      'import { useWorkflowEnvironmentIds } from "./workflows/useWorkflowEnvironmentIds";\n',
      'import { ThreadwallIcon, setThreadwall, useThreadwallEnabled } from "../threadwall/Integration";\n',
    ),
    after(
      "  const workflowsReachable = useWorkflowEnvironmentIds().length > 0;\n",
      "  const threadwallEnabled = useThreadwallEnabled();\n",
    ),
    before(
      '  actionItems.push({\n    kind: "action",\n    value: "action:usage",\n',
      `  actionItems.push({
    kind: "action",
    value: "action:threadwall",
    searchTerms: ["threadwall", "kanban", "board", "columns", "cards", "threads", "turn on", "enable"],
    title: gt\`Open Threadwall\`,
    icon: <ThreadwallIcon className={ITEM_ICON_CLASS} />,
    run: async () => {
      setThreadwall(router, true);
    },
  });
  if (threadwallEnabled) {
    actionItems.push({
      kind: "action",
      value: "action:threadwall-exit",
      searchTerms: ["threadwall", "kanban", "board", "turn off", "disable", "exit"],
      title: gt\`Exit Threadwall\`,
      icon: <ThreadwallIcon className={ITEM_ICON_CLASS} />,
      run: async () => {
        setThreadwall(router, false);
      },
    });
  }

`,
    ),
  ],
  // The board hides the sidebar with its toggle and shortcut. Shortcuts live as long as the shell.
  "components/AppSidebarLayout.tsx": [
    after(
      'import { isAppModalPage } from "./sidebar/mainAppLocation";\n',
      `import {
  boardShellProps,
  ThreadwallCollapsedItem,
  ThreadwallViewContext,
  registerThreadwallCommands,
  useThreadwallView,
} from "../threadwall/Integration";
`,
    ),
    after(
      "    registerPullRequestsEscapeCommand(router),\n",
      "    registerThreadwallCommands(router),\n",
    ),
    before(
      "  const isMacosDesktop = macosDesktopBridge() !== null;\n",
      '  const threadwallView = useThreadwallView();\n  const boardShown = showSidebar && threadwallView.shown === "board";\n',
    ),
    after(
      '        storageKey="chat_thread_sidebar_open"\n',
      "        {...(boardShown ? boardShellProps : {})}\n",
    ),
    {
      find: "        {children}\n        <BackgroundThreadAnnouncer />\n",
      replace:
        "        <ThreadwallViewContext value={threadwallView}>{children}</ThreadwallViewContext>\n" +
        "        <BackgroundThreadAnnouncer />\n",
    },
    {
      find: "        <SidebarControl showSidebar={showSidebar} />\n",
      replace:
        "        <SidebarControl showSidebar={showSidebar && !boardShown} />\n" +
        "        {showSidebar ? <ThreadwallCollapsedItem shown={threadwallView.shown} /> : null}\n",
    },
  ],
};

/** T3 finds its pages by file name, so Threadwall's page needs one of its own there. */
const ROUTE_FILE = "routes/_chat.settings.threadwall.tsx";
const ROUTE = `import { createFileRoute } from "@tanstack/react-router";

import { ThreadwallSettings } from "../threadwall/Settings";

export const Route = createFileRoute("/_chat/settings/threadwall")({ component: ThreadwallSettings });
`;

/** The files of T3's own that the edits change, relative to its checkout. */
export const patchedFiles = Object.keys(EDITS).map((name) => `${WEB_SOURCE}/${name}`);

function replaceOnce(source, { find, replace }, file) {
  const matches = source.split(find).length - 1;
  if (matches !== 1) {
    throw new Error(
      `Threadwall: expected 1 match in ${file}, found ${matches}: ${JSON.stringify(find)}`,
    );
  }
  return source.replace(find, () => replace);
}

/** Applies every edit to the T3 Code checkout at the absolute path `root`, or throws before writing. */
export function integrate(root) {
  if (typeof root !== "string" || !isAbsolute(root)) {
    throw new TypeError("Threadwall: integrate(root) needs an absolute path");
  }
  for (const file of REQUIRED_FILES) {
    if (!existsSync(join(root, file))) throw new Error(`Threadwall: missing ${file}`);
  }

  const outputs = Object.entries(EDITS).map(([name, edits]) => {
    const file = `${WEB_SOURCE}/${name}`;
    const source = readFileSync(join(root, file), "utf8");
    return [file, edits.reduce((text, edit) => replaceOnce(text, edit, file), source)];
  });
  // Fails if a later T3 has a page of that name.
  writeFileSync(join(root, WEB_SOURCE, ROUTE_FILE), ROUTE, { flag: "wx" });
  for (const [file, text] of outputs) writeFileSync(join(root, file), text);
}
