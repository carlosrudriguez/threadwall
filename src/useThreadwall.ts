/**
 * Project T3's visible threads and unsent drafts onto the Threadwall board.
 * Use the sidebar's reactive state, row lookups and layout, native routes, and existing draft handler.
 */
import {
  parseScopedProjectKey,
  parseScopedThreadKey,
  scopedProjectKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { asLaunchingThread, isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { threadLimitNoticeResetAt } from "@t3tools/client-runtime/state/thread-execution";
import { effectiveSnoozed, hasUnseenRunFailure, isIndefiniteSnooze, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { resolveSettledThreadTimestamp, toSortableTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  hasUnseenCompletion,
  resolveThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useMemo, type ComponentProps } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  type DraftId,
  useComposerDraftStore,
  useUnsentThreadKeys,
  usePromotingDraftThreadKeys,
} from "../composerDraftStore";
import { usePendingKeyOwners } from "../components/chat/pendingKeys";
import { useSidebarLookups } from "../components/Sidebar";
import { resolveThreadLastVisitedAt, resolveWorkingStartedAt, useSnoozeWakeClock } from "../components/Sidebar.logic";
import {
  draftTerminalLabel,
  type SidebarDraftRow,
  useDraftTerminalLabels,
  useSidebarDrafts,
} from "../components/sidebar/SidebarDraftBlock";
import { resolveSidebarRowLayout, setSidebarRowTokenForm } from "../components/sidebar/sidebarRowLayout";
import { resolveSidebarThreadStatus, type SidebarProviderEntry, type SidebarThreadRow } from "../components/sidebar/SidebarThreadRow";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useClientSettings } from "../hooks/useSettings";
import { resolveThreadActionProjectRef, threadHasStarted } from "../lib/chatThreadActions";
import { isLatestRunSettled } from "../session-logic";
import { useDelegatedUnderParent, useQuietThreadShells } from "../state/entities";
import { useEnvironmentMachines } from "../state/environments";
import { buildDraftThreadRouteParams, buildThreadRouteParams } from "../threadRoutes";
import { useEnvironmentScopeDenied } from "../state/session";
import { useThreadSelectionStore } from "../threadSelectionStore";
import { useUiStateStore } from "../uiStateStore";
import { useHistory } from "./useHistory";
import { type Card, effectiveProject, limitReset } from "./model";

type ThreadRow = ComponentProps<typeof SidebarThreadRow>;
type DraftRow = ComponentProps<typeof SidebarDraftRow>;
type SharedRow = "project" | "projectIconFallbacks" | "projectDisplayName";
export type CardProvider = {
  environment: ThreadRow["thread"]["environmentId"];
  label: string | null;
  instance: string;
  entry: SidebarProviderEntry | undefined;
  model: string;
};
/** A card with what T3's own row for it needs. Exactly one of `thread` and `draft` is set. */
export type BoardCard = Card & {
  usage?: CardProvider;
  thread?: Pick<ThreadRow, SharedRow | "thread" | "environmentLabel" | "environmentMachine" |
    "providerEntryByInstanceId" | "wokeAt" | "pinningSupported" | "multiplePullRequestsSupported">;
  draft?: Pick<DraftRow, SharedRow | "draftId" | "composer" | "fallbackLabel">;
};

const NO_PROVIDERS: ThreadRow["providerEntryByInstanceId"] = new Map();
const NO_FALLBACKS: NonNullable<ThreadRow["projectIconFallbacks"]> = [];

/** The card as this connection may move it. T3 lets a read-only one neither settle nor un-settle. */
export function usePermitted<T extends BoardCard | undefined>(card: T): T {
  const denied = useEnvironmentScopeDenied(card?.thread?.thread.environmentId ?? null, AuthOrchestrationOperateScope);
  return card && denied ? { ...card, settles: false } : card;
}

/**
 * Settling a thread puts its last outcome away. Only something newer brings the thread back.
 * T3 settles idle threads by itself, dated to their last activity. That outcome stays out until it has been seen.
 */
function isPutAway(thread: EnvironmentThreadShell, lastVisitedAt: string | undefined) {
  if (thread.settledOverride !== "settled" || !thread.settledAt) return false;
  const completed = Date.parse(thread.latestRun?.completedAt ?? "");
  const settled = Date.parse(thread.settledAt);
  if (completed !== settled) return !(completed > settled);
  return !hasUnseenCompletion({ ...thread, lastVisitedAt })
    && !hasUnseenRunFailure({ latestRun: thread.latestRun, lastVisitedAt });
}

/** The column and words for a thread as T3 knows it, before any place it was given on the board. */
export function threadState(
  thread: EnvironmentThreadShell,
  lastVisitedAt: string | undefined,
  gt: ReturnType<typeof useGT>,
): Pick<Card, "lane" | "status" | "urgent" | "explains" | "settles" | "reopens"> {
  const status = resolveThreadListStatus(thread);
  // T3's server refuses to settle a thread that is at work or waits for an approval. It would accept one with
  // another open question or a guest request, but the board never puts those away.
  switch (status) {
    case "approval":
      return { lane: "review", status: gt`Needs approval`, urgent: true };
    case "action":
      return { lane: "review", status: gt`Needs you`, urgent: true };
    case "input":
      return { lane: "review", status: gt`Needs input`, urgent: true };
    case "request":
      return { lane: "review", status: gt`Guest Request`, urgent: true };
    case "connecting":
      return { lane: "running", status: gt`Connecting` };
    case "reconnecting":
      return { lane: "running", status: gt`Reconnecting` };
    case "offline":
      return { lane: "review", status: gt`Offline`, urgent: true };
    case "preparing":
      return { lane: "running", status: gt`Setting up` };
    case "working":
      return { lane: "running", status: gt`Working` };
    case "waiting":
      // A parked runtime can also have a finished plan awaiting the user's decision.
      if (isThreadWorking(thread)) return { lane: "running", status: gt`Waiting` };
      break;
  }
  const stopped =
    thread.latestRun?.status === "interrupted" || thread.latestRun?.status === "cancelled";
  const open = openState(thread, status, stopped, lastVisitedAt, gt);
  if (thread.settledOverride === "settled" && (isPutAway(thread, lastVisitedAt) ||
      !(open.urgent || hasUnseenCompletion({ ...thread, lastVisitedAt })))) {
    return { lane: "done", status: stopped ? open.status : gt`Settled`, explains: stopped, settles: true,
      reopens: open.urgent ? "urgent" : open.lane };
  }
  return { ...open, settles: true };
}

/** Where a thread that has come to rest belongs while it is not settled. */
function openState(
  thread: EnvironmentThreadShell,
  status: ReturnType<typeof resolveThreadListStatus>,
  stopped: boolean,
  lastVisitedAt: string | undefined,
  gt: ReturnType<typeof useGT>,
): { lane: "todo" | "review"; status: string; urgent?: boolean; explains?: boolean } {
  if (status === "limited") return { lane: "review", status: gt`Limited`, urgent: true };
  if (thread.latestRun?.status === "failed") {
    return { lane: "review", status: gt`Failed`, urgent: hasUnseenRunFailure({ latestRun: thread.latestRun, lastVisitedAt }) };
  }
  if (status === "failed") return { lane: "review", status: gt`Failed`, urgent: true };
  if (
    thread.interactionMode === "plan" &&
    thread.hasActionableProposedPlan &&
    isLatestRunSettled(thread.latestRun, thread.runtime)
  ) {
    return { lane: "review", status: gt`Plan Ready`, urgent: true, explains: true };
  }
  if (hasUnseenCompletion({ ...thread, lastVisitedAt })) return { lane: "review", status: gt`Completed` };
  if (!threadHasStarted(thread)) return { lane: "todo", status: gt`Not started`, explains: true };
  // Read, but not settled yet. T3's label or time is enough for that.
  return { lane: "review", status: stopped ? gt`Stopped` : gt`Done`, explains: stopped };
}

// T3 0.1.18 only timestamps draft creation. Observe edits while the composer is
// open as well as on the board. Never serialise the prompt or a content fingerprint.
const edited = new Map<string, number>();
const CONTENT = ["images", "files", "terminalContexts", "previewAnnotations", "reviewComments",
  "threadContexts", "environmentContexts"] as const;
type DraftContent = ReturnType<typeof useComposerDraftStore.getState>["draftsByThreadKey"][string];

/** Opening a draft replaces its object and settings, which must not count as an edit. */
function contentChanged(next: DraftContent | undefined, prev: DraftContent | undefined) {
  if (next === prev) return false;
  if ((next?.prompt ?? "") !== (prev?.prompt ?? "")) return true;
  if ((next?.replyTo ?? null) !== (prev?.replyTo ?? null)) return true;
  return CONTENT.some(key => {
    const [a, b]: ReadonlyArray<unknown>[] = [next?.[key] ?? [], prev?.[key] ?? []];
    return a!.length !== b!.length || a!.some((item, index) => item !== b![index]);
  });
}

useComposerDraftStore.subscribe((next, prev) => {
  if (next.draftsByThreadKey === prev.draftsByThreadKey &&
      next.draftThreadsByThreadKey === prev.draftThreadsByThreadKey) return;
  for (const id of edited.keys()) if (!next.draftThreadsByThreadKey[id]) edited.delete(id);
  for (const id of Object.keys(next.draftThreadsByThreadKey)) {
    if (prev.draftThreadsByThreadKey[id] && contentChanged(next.draftsByThreadKey[id], prev.draftsByThreadKey[id])) {
      edited.set(id, Math.max(Date.now(), (edited.get(id) ?? 0) + 1));
    }
  }
});

/**
 * When the limit that stopped a thread resets, or when T3 will carry on by itself, which can be a later try of its own.
 * T3 keeps the reset with the failure. The provider's windows cannot say which of them stopped the run.
 */
function recovery(thread: EnvironmentThreadShell, now: string): Pick<Card, "resets" | "resumes"> {
  const { latestRun: run, limitRecovery: plan, snoozedUntil } = thread;
  const after = (at: string | null | undefined) => limitReset(at, run?.completedAt ?? run?.requestedAt ?? thread.updatedAt);
  const next = threadLimitNoticeResetAt(thread, Date.parse(now));
  const resumesAt = plan?.autoResume && plan.runId === run?.runId && plan.resetAt === next
    && !(snoozedUntil && isIndefiniteSnooze(snoozedUntil)) ? after(next) : undefined;
  if (resumesAt === undefined) return { resets: after(thread.runtime?.usageLimitResetAt) };
  // A snooze that lasts longer holds the thread until it ends.
  return { resets: Math.max(resumesAt, Date.parse(snoozedUntil ?? "") || 0), resumes: true };
}

/** Only time the current run or a known pair of endpoints. An edit or settlement is never a stop time. */
function activity(thread: EnvironmentThreadShell, lane: Card["lane"], asks: Card["asks"]) {
  const run = thread.latestRun;
  const runtime = thread.runtime;
  const request = thread.source.pendingRuntimeRequest;
  const requested = asks === "approval" && thread.hasPendingApprovals ? request?.createdAt?.epochMilliseconds
    : asks === "input" || asks === "action" ? toSortableTimestamp(thread.pendingUserInputAt ?? undefined) ?? undefined
    : undefined;
  const current = lane === "running" || requested !== undefined;
  const activeStart = current ? runtime?.activityStartedAt : null;
  const sameRun = !runtime?.activeRunId || runtime.activeRunId === run?.runId;
  const start = activeStart ?? (current && (!sameRun || run?.completedAt) ? null : run?.startedAt);
  const started = toSortableTimestamp(start ?? undefined) ?? undefined;
  const finished = current ? undefined : toSortableTimestamp(run?.completedAt ?? undefined) ?? undefined;
  const message = thread.source.latestVisibleMessage;
  const task = thread.pendingBackgroundTasks?.find(item => item.description?.trim());
  const background = task?.description?.trim();
  const progress = lane !== "running" ? undefined
    : thread.blockedOnThreadWait ? "Waiting for another thread"
    : background ? background.slice(0, 120)
    : message?.role === "assistant" && started !== undefined && message.updatedAt?.epochMilliseconds >= started
      && message.text.trim() ? message.text.trim().slice(0, 160) : undefined;
  const progressLabel = !progress || thread.blockedOnThreadWait ? undefined : background ? "Background" : "Latest update";
  // The native status already shows a live clock for Working and Setting up.
  const nativeClock = (asks === "working" || asks === "preparing") && resolveWorkingStartedAt(thread) !== null;
  return { started: !nativeClock && (current || finished !== undefined) ? started : undefined, finished, requested, progress, progressLabel };
}

/** With `everywhere`, `elsewhere` holds the threads of other projects that the filter leaves out of `cards`. */
export function useThreadwall(projectFilter: string, query: string, everywhere: boolean) {
  const gt = useGT();
  const router = useRouter();
  const newThread = useHandleNewThread();
  const unsent = useUnsentThreadKeys();
  const shells = useQuietThreadShells(true);
  const delegatedUnderParent = useDelegatedUnderParent();
  const launching = new Set(usePromotingDraftThreadKeys());
  const now = new Date(useSnoozeWakeClock(shells)).toISOString();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const excluded = new Set(useUiStateStore((state) => state.sidebarExcludedEnvironmentIds));
  const lookups = useSidebarLookups(excluded);
  const providerFor = (environment: CardProvider["environment"], instance: string, model: string): CardProvider => ({
    environment, instance, model, label: lookups.environmentLabelById.get(environment) ?? null,
    entry: lookups.providerEntriesByEnvironment.get(environment)?.get(instance),
  });
  const machines = useEnvironmentMachines();
  const storedLayout = useClientSettings((settings) => settings.sidebarRowLayout);
  // Cards are wider and taller than rows, so their titles always wrap onto a second line.
  const layout = useMemo(
    () => setSidebarRowTokenForm(resolveSidebarRowLayout(storedLayout), "title", "wrap"), [storedLayout],
  );
  const rowProject = (environmentId: string, projectId: string) => {
    const key = `${environmentId}:${projectId}` as Parameters<typeof lookups.projectByKey.get>[0];
    return {
      project: lookups.projectByKey.get(key) ?? null,
      projectIconFallbacks: lookups.projectIconFallbacksByKey.get(key) ?? NO_FALLBACKS,
      projectDisplayName: lookups.projectDisplayNameByKey.get(key) ?? null,
    };
  };
  const labels = new Map(lookups.environments.filter((env) => !excluded.has(env.environmentId))
    .map((env) => [env.environmentId, env.label]));
  const available = lookups.projects
    .filter(p => !excluded.has(p.environmentId))
    .map(p => ({
      id: scopedProjectKey(scopeProjectRef(p.environmentId, p.id)),
      name: labels.size > 1 ? `${p.title} · ${labels.get(p.environmentId) ?? p.environmentId}` : p.title,
      path: p.workspaceRoot,
      archived: p.archivedAt != null,
    }));
  const names = new Map<string, number>();
  for (const p of available) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  const projects = available.map(p => {
    if (names.get(p.name) === 1) return p;
    const samePath = available.some(q => q.id !== p.id && q.name === p.name && q.path === p.path);
    const qualifier = !p.path || samePath ? p.id : p.path;
    return { ...p, name: `${p.name} · ${qualifier}` };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const creatable = projects.filter(p => !p.archived);
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  const projectKeys = new Set(projectNames.keys());
  const project = effectiveProject(new Set(creatable.map(p => p.id)), projectFilter);
  const scope = project ? new Set([project]) : projectKeys;
  const visible = (scopedProjectKeys: Set<string>) => filterVisibleThreadListThreads(shells, { scopedProjectKeys, delegatedUnderParent });
  const threads = visible(scope);

  const history = useHistory(threads, scope, project, query);
  const cards: BoardCard[] = [];
  const elsewhere: BoardCard[] = [];
  for (const shell of everywhere && project ? visible(projectKeys) : threads) {
    if (shell.deletedAt != null) continue;
    const snoozedUntil = effectiveSnoozed(shell, { now }) ? shell.snoozedUntil : null;
    const id = scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id));
    const thread = launching.has(id) ? asLaunchingThread(shell) : shell;
    const projectId = scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId));
    const lastVisit = resolveThreadLastVisitedAt(thread.lastVisitedAt, visits[id]);
    const state = threadState(thread, lastVisit, gt);
    const status = resolveThreadListStatus(thread);
    const wake = threadWokeAt(thread, { now });
    const wokeAt = wake && thread.settledOverride !== "settled" &&
      (!lastVisit || Date.parse(lastVisit) < Date.parse(wake)) ? wake : undefined;
    const updated = toSortableTimestamp(thread.updatedAt) ?? toSortableTimestamp(thread.createdAt) ?? 0;
    // T3 shows these times at once and the update only with its server's answer, so the order never shifts between.
    const arrived = state.lane === "done"
      ? toSortableTimestamp(resolveSettledThreadTimestamp(thread) ?? undefined) ?? updated
      : Math.max(updated, toSortableTimestamp(thread.unsettledAt ?? undefined) ?? 0);
    const instance = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
    const detail = thread.source.latestVisibleMessage?.text.trim().slice(0, 240);
    const entries = lookups.providerEntriesByEnvironment.get(thread.environmentId) ?? NO_PROVIDERS;
    const limit = status === "limited" ? recovery(thread, now) : {};
    const connected = lookups.serverConfigs.has(thread.environmentId);
    const row = rowProject(thread.environmentId, thread.projectId);
    const usage = providerFor(thread.environmentId, instance, thread.modelSelection.model);
    const environmentLabel = usage.label;
    (scope.has(projectId) ? cards : elsewhere).push({
      id,
      title: thread.title.trim() || gt`New thread`,
      projectId,
      project: projectNames.get(projectId)!,
      updated,
      begun: toSortableTimestamp(thread.latestRun?.startedAt ?? thread.createdAt) ?? 0,
      arrived,
      ...state,
      settles: !!state.settles && connected,
      activity: [thread.latestRun?.runId, thread.latestRun?.status, thread.latestRun?.completedAt, ""].join("/"),
      ...activity(thread, state.lane, status),
      ...limit,
      ...(snoozedUntil ? { snoozedUntil } : {}),
      // A snooze that ends before the reset leaves the thread waiting in Review.
      ...(snoozedUntil && status === "limited"
        ? { wakes: limit.resumes && limit.resets! <= Date.parse(snoozedUntil) ? "resume" : "review" } : {}),
      unsent: unsent.has(id),
      failed: status === "failed" || thread.latestRun?.status === "failed",
      ...(state.urgent ? { asks: status } : {}),
      lane: wokeAt && state.lane !== "running" ? "review" : state.lane,
      ...(wokeAt ? { wokeAt } : {}),
      pinned: thread.pinnedAt != null,
      settled: thread.settledOverride === "settled",
      settling: [thread.settledOverride, thread.settledAt, thread.unsettledAt].join("/"),
      unread: hasUnseenCompletion({ ...thread, lastVisitedAt: lastVisit }),
      provider: usage.entry?.displayName ?? instance,
      usage,
      keywords: [row.projectDisplayName, environmentLabel, thread.settledOverride === "settled" ? gt`Settled` : "", snoozedUntil ? gt`Snoozed` : "",
        resolveSidebarThreadStatus(thread, lastVisit, wake, gt).topStatus?.label].join(" "),
      thread: {
        ...row, thread, environmentLabel, wokeAt: wake,
        environmentMachine: machines.get(thread.environmentId) ?? "server",
        providerEntryByInstanceId: entries,
        pinningSupported: connected,
        multiplePullRequestsSupported: connected,
      },
      ...(thread.branch ? { branch: thread.branch } : {}),
      ...(detail && detail !== thread.title ? { detail } : {}),
    });
  }

  const terminals = useDraftTerminalLabels();
  const { draftIds } = useSidebarDrafts(scope, null, terminals, excluded);
  const pendingKeys = usePendingKeyOwners();
  const sessions = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const drafts = useComposerDraftStore(
    useShallow(store => draftIds.map(id => store.draftsByThreadKey[id])),
  );
  for (const [index, draftId] of draftIds.entries()) {
    const session = sessions[draftId];
    if (!session || session.promotedTo != null) continue;
    const projectId = scopedProjectKey(scopeProjectRef(session.environmentId, session.projectId));
    const fallbackLabel = draftTerminalLabel(session, terminals) ?? (pendingKeys.has(draftId) ? gt`API key` : null);
    const row = rowProject(session.environmentId, session.projectId);
    const composer = drafts[index];
    const selection = composer?.activeProvider && composer.modelSelectionByProvider[composer.activeProvider];
    cards.push({
      id: `draft:${draftId}`,
      title: composer?.prompt.trim().split("\n", 1)[0]?.slice(0, 160) || fallbackLabel || gt`New thread`,
      projectId,
      project: projectNames.get(projectId)!,
      updated: edited.get(draftId) ?? toSortableTimestamp(session.createdAt) ?? 0,
      begun: toSortableTimestamp(session.createdAt) ?? 0,
      lane: "todo",
      status: gt`Draft`,
      keywords: row.projectDisplayName ?? "",
      draft: { ...row, draftId, composer: composer ?? null, fallbackLabel },
      ...(selection && { usage: providerFor(session.environmentId, selection.instanceId, selection.model) }),
      ...(session.branch ? { branch: session.branch } : {}),
    });
  }

  function open(id: string) {
    useThreadSelectionStore.getState().clearSelection();
    if (id.startsWith("draft:")) {
      const draft = id.slice("draft:".length) as DraftId;
      void router.navigate({ to: "/draft/$draftId", params: buildDraftThreadRouteParams(draft) });
      return;
    }
    const ref = parseScopedThreadKey(id);
    if (ref) {
      void router.navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    }
  }

  function create(projectId?: string) {
    const preferred = resolveThreadActionProjectRef({
      ...newThread,
      activeThread: newThread.activeThread ?? undefined,
    });
    const key = projectId || (preferred && scopedProjectKey(preferred));
    if (!key || !creatable.some(p => p.id === key)) return;
    const ref = parseScopedProjectKey(key);
    if (ref) void newThread.handleNewThread(ref);
  }

  return { cards, elsewhere, layout, projects: creatable, project, open, create, history };
}
