/**
 * Finds the threads that organise others, reads the plan each one keeps, and joins it with T3's live thread states.
 * Depends on T3's thread list, file reader and thread lookup. Asks a server only for what the list does not say, and
 * keeps the answers in memory. Never writes to a plan or a thread.
 */
import { parseScopedThreadKey, scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createEnvironmentRpcQueryAtomFamily, executeAtomQuery, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { AuthFilesystemReadScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isDelegatedAppThread, isProviderNativeSubagentThread, ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { resolveThreadLastVisitedAt, useSnoozeWakeClock } from "../components/Sidebar.logic";
import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useProjects, useQuietThreadShells, useThreadShell } from "../state/entities";
import { useConnectedEnvironmentIds } from "../state/environments";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentScopeDenied } from "../state/session";
import { useUiStateStore } from "../uiStateStore";
import { useOrchestratorMarks } from "./orchestrators";
import { parsePlan, planPath, type Plan } from "./plan";
import { buildRoute, joinWork, nameAreas, type RouteGraph, type WorkState } from "./routeGraph";
import { threadState } from "./useThreadwall";

export type Orchestrator = {
  /** The card of its thread. */
  id: string;
  title: string;
  project: string;
  /** Where its agent works, and so where it keeps the plan. */
  folder: string | null;
  settled: boolean;
  working: boolean;
  marked: boolean;
  /** Cards of the threads it started. */
  started: string[];
};
/** What the map says about one item. Without a thread of its own there is no `key`. */
export type RouteThread = { key?: string; title: string; status: string; snoozed: boolean };
export type RouteState = {
  /** Beside a graph, the newest read went wrong and the last good plan is shown. */
  problem: "loading" | "none" | "broken" | "unreadable" | null;
  graph: RouteGraph | null;
  /** By plan item. */
  threads: ReadonlyMap<string, RouteThread>;
  /** Unfinished threads it started that the plan does not name. */
  unplanned: string[];
  /** Entries and links in the plan that could not be used. */
  ignored: number;
};

const AT_ONCE = 8;
const ANSWER_MS = 20_000;
const AGAIN_MS = 60_000;
const READ_MS = 5_000;

/** T3 has no query of its own for a thread that is not in its list. The offline tests replace it. */
export const routeQueries = {
  thread: createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
    label: "environment-data:threadwall:thread", tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection, staleTimeMs: 0, idleTtlMs: 1000,
  }),
};

/** T3's server wraps the reason, and of that only names and messages reach the browser. */
function isGone(error: unknown) {
  for (let cause = error; cause instanceof Error; cause = cause.cause) if (cause.name === "ProjectionStoreThreadNotFoundError") return true;
  return false;
}

/** Null when the server gave no answer, which says nothing about the thread. */
async function askThread({ environmentId, threadId }: ScopedThreadRef, fields: readonly "runs"[]) {
  const atom = routeQueries.thread({ environmentId, input: { threadId, fields, acceptPrunedOffWindowMessages: true } });
  const answer = await executeAtomQuery(appAtomRegistry, atom,
    { refresh: true, reportFailure: false, signal: AbortSignal.timeout(ANSWER_MS) });
  return answer._tag === "Success" ? answer.value : isGone(squashAtomCommandFailure(answer)) ? "gone" as const : null;
}

let turn = Promise.resolve();
/**
 * Answers by card, for the session. Anything not final is asked again after a while, when something else changes.
 * A lookup that fails leaves the answer from before, if any, and `again` lets it be made at once.
 */
function lookups<T>(ask: (thread: ScopedThreadRef) => Promise<{ value: T; final: boolean } | null>, unanswered: T) {
  const useAnswers = create<Readonly<Record<string, T>>>()(() => ({}));
  const until = new Map<string, number>();
  const failed = new Set<string>();
  const again = () => {
    for (const id of failed) until.delete(id);
    failed.clear();
  };
  const want = (ids: string[]) => {
    const fresh = ids.filter(id => (until.get(id) ?? 0) <= Date.now());
    for (const id of fresh) until.set(id, Infinity);
    for (let start = 0; start < fresh.length; start += AT_ONCE) {
      const batch = fresh.slice(start, start + AT_ONCE);
      turn = turn.then(async () => {
        const answers = await Promise.all(batch.map(async id => {
          const thread = parseScopedThreadKey(id);
          const answer = thread && await ask(thread);
          if (!answer?.final) until.set(id, Date.now() + AGAIN_MS);
          if (!answer) failed.add(id);
          return [id, answer ? answer.value : useAnswers.getState()[id] ?? unanswered] as const;
        }));
        useAnswers.setState(Object.fromEntries(answers));
      });
    }
  };
  return { useAnswers, want, again };
}

/** The card of the thread whose agent launched this one. The live list leaves it out. */
const launchers = lookups<string | null>(async thread => {
  const found = await askThread(thread, []);
  if (!found || found === "gone") return found && { value: null, final: false };
  const from = found.thread.launchedFrom;
  return { value: from ? scopedThreadKey(scopeThreadRef(from.environmentId ?? thread.environmentId, from.threadId)) : null, final: true };
}, null);

type Absent = { state: WorkState; title?: string };
/** Threads a plan names that are not in the live list, which leaves out idle helpers and what was settled long ago. */
const absentees = lookups<Absent>(async ref => {
  const found = await askThread(ref, ["runs"]);
  if (!found || found === "gone") return found && { value: { state: "missing" }, final: false };
  const { thread, runs } = found;
  const last = runs.reduce<(typeof runs)[number] | undefined>((latest, run) => latest && latest.ordinal > run.ordinal ? latest : run, undefined);
  const over = thread.settledOverride === "settled" || thread.archivedAt != null || isDelegatedAppThread(thread) && last?.status === "completed";
  return { value: { state: over ? "settled" : "review", title: thread.title }, final: over };
}, { state: "unknown" });

const keyOf = (shell: EnvironmentThreadShell) => scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id));

/** Marked threads, and those that started at least two others. Unfinished first, then the newest. */
export function useOrchestrators(active: boolean): Orchestrator[] {
  const shells = useQuietThreadShells();
  const marks = useOrchestratorMarks();
  const projects = useProjects();
  const connected = useConnectedEnvironmentIds();
  const excluded = useUiStateStore(state => state.sidebarExcludedEnvironmentIds);
  const launchedBy = launchers.useAnswers();
  useEffect(() => launchers.again(), [connected]);
  useEffect(() => {
    if (!active) return;
    launchers.want(shells.filter(shell => shell.source.creationSource === "mcp" && !shell.lineage.parentThreadId
      && connected.includes(shell.environmentId)).map(keyOf));
  }, [active, shells, connected]);
  return useMemo(() => {
    if (!active) return [];
    const started = new Map<string, string[]>();
    for (const shell of shells) {
      const { parentThreadId, relationshipToParent } = shell.lineage;
      const helper = relationshipToParent === "subagent" && parentThreadId;
      if (helper && isProviderNativeSubagentThread({ lineage: shell.lineage, creationSource: shell.source.creationSource })) continue;
      const from = helper ? scopedThreadKey(scopeThreadRef(shell.environmentId, parentThreadId)) : launchedBy[keyOf(shell)];
      if (from) started.set(from, [...started.get(from) ?? [], keyOf(shell)]);
    }
    return shells.filter(shell => shell.archivedAt == null && !excluded.includes(shell.environmentId)
      && (Object.hasOwn(marks, keyOf(shell)) || (started.get(keyOf(shell))?.length ?? 0) > 1))
      .toSorted((a, b) => Number(a.settledOverride === "settled") - Number(b.settledOverride === "settled")
        || b.createdAt.localeCompare(a.createdAt))
      .map(shell => {
        const project = projects.find(p => p.environmentId === shell.environmentId && p.id === shell.projectId);
        return { id: keyOf(shell), title: shell.title, project: project?.title ?? "", folder: shell.worktreePath ?? project?.workspaceRoot ?? null,
          settled: shell.settledOverride === "settled", working: shell.latestRun?.status === "running",
          marked: Object.hasOwn(marks, keyOf(shell)), started: started.get(keyOf(shell)) ?? [] };
      });
  }, [active, shells, marks, projects, excluded, launchedBy]);
}

type PlanFile = { problem: "none" | "broken" | "unreadable" | null; plan: Plan | null };
const usePlans = create<Readonly<Record<string, PlanFile>>>()(() => ({}));
const lastRead = new Map<string, number>();

/** A later read that fails keeps the plan from before. One that finds no file does not. */
async function readPlan(id: string, { environmentId, threadId }: ScopedThreadRef, cwd: string) {
  const started = Date.now();
  lastRead.set(id, started);
  const atom = projectEnvironment.readFile({ environmentId, input: { cwd, relativePath: planPath(threadId), allowMissing: true } });
  const answer = await executeAtomQuery(appAtomRegistry, atom,
    { refresh: true, reportFailure: false, signal: AbortSignal.timeout(ANSWER_MS) });
  // A slow answer must not replace a newer one.
  if (lastRead.get(id) !== started) return;
  const file = answer._tag === "Success" ? answer.value : null;
  const plan = file && file.exists !== false && !file.truncated ? parsePlan(file.contents) : null;
  const problem = !file ? "unreadable" : file.exists === false ? "none" : plan ? null : "broken";
  usePlans.setState(state => ({ [id]: { problem, plan: plan ?? (problem === "none" ? null : state[id]?.plan ?? null) } }));
}

const NO_THREADS: ReadonlyMap<string, RouteThread> = new Map();

/** The route of one orchestrator. Reads its plan only while `reading`, again when its thread changes. */
export function useRoute(orchestrator: Orchestrator | null, reading: boolean): RouteState {
  const gt = useGT();
  const id = orchestrator?.id ?? null;
  const folder = orchestrator?.folder ?? null;
  const thread = useMemo(() => id === null ? null : parseScopedThreadKey(id), [id]);
  const environmentId = thread?.environmentId ?? null;
  const denied = useEnvironmentScopeDenied(environmentId, AuthFilesystemReadScope);
  const online = useConnectedEnvironmentIds().includes(environmentId!);
  const updated = useThreadShell(thread)?.updatedAt;
  const readable = online && !denied && folder !== null;
  useEffect(() => {
    if (!reading || !readable || !id || !thread) return;
    const timer = window.setTimeout(() => void readPlan(id, thread, folder), Math.max(0, (lastRead.get(id) ?? 0) + READ_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [reading, readable, id, thread, folder, updated]);

  const file = usePlans(state => id === null ? undefined : state[id]);
  const plan = file?.plan ?? null;
  const shells = useQuietThreadShells();
  const visits = useUiStateStore(state => state.threadLastVisitedAtById);
  const now = new Date(useSnoozeWakeClock(shells)).toISOString();
  const absent = absentees.useAnswers();
  const live = useMemo(() => new Map(shells.map(shell => [keyOf(shell), shell])), [shells]);
  const named = useMemo(() => new Map(plan?.items.flatMap(item => item.thread && environmentId
    ? [[item.id, `${environmentId}:${item.thread}`] as const] : [])), [plan, environmentId]);
  const away = JSON.stringify([...new Set(named.values())].filter(key => !live.has(key)));
  useEffect(() => { if (online) absentees.again(); }, [online]);
  useEffect(() => { if (reading && online) absentees.want(JSON.parse(away) as string[]); }, [reading, online, away, updated]);

  const look = (key: string, shell: EnvironmentThreadShell) => {
    const seen = threadState(shell, resolveThreadLastVisitedAt(shell.lastVisitedAt, visits[key]), gt);
    // T3 hides an idle helper, so nobody could settle one. Its result goes to the orchestrator.
    const over = seen.lane === "done" || shell.archivedAt != null || seen.lane === "review" && !seen.urgent
      && isDelegatedAppThread(shell.source) && shell.latestRun?.status === "completed";
    return { ...seen, over };
  };
  const states: Record<string, WorkState> = {};
  const known = new Map<string, Omit<RouteThread, "key">>();
  let complete = true;
  for (const key of new Set(named.values())) {
    const shell = live.get(key);
    const other = absent[key];
    if (shell) {
      const { lane, status, urgent, over } = look(key, shell);
      states[key] = over ? "settled" : lane === "running" ? "working" : lane === "review" ? "review" : "todo";
      known.set(key, { title: shell.title, status: lane === "review" && !urgent ? gt`Review` : status, snoozed: effectiveSnoozed(shell, { now }) });
    } else if (other) {
      states[key] = other.state;
      const status = other.state === "missing" ? gt`Thread not found` : other.state === "unknown" ? gt`Could not be checked` : gt`Review`;
      known.set(key, { title: other.title ?? "", status, snoozed: false });
    } else complete = false;
  }

  // The graph is worked out again only when a state changes, not on every update of a thread.
  const summary = JSON.stringify(states);
  const graph = useMemo(() => {
    if (!plan) return null;
    const stateOf = JSON.parse(summary) as Record<string, WorkState>;
    return buildRoute(joinWork(nameAreas(plan.items), key => stateOf[`${environmentId}:${key}`] ?? "missing"));
  }, [plan, summary, environmentId]);
  const uses = new Map<string, number>();
  for (const key of named.values()) uses.set(key, (uses.get(key) ?? 0) + 1);
  const threads = new Map<string, RouteThread>(plan?.items.map(item => {
    const key = named.get(item.id);
    const info = key === undefined ? undefined : known.get(key);
    // Items that share a thread keep their own names, as its title cannot tell them apart.
    const title = info?.title && uses.get(key!) === 1 ? info.title : item.title;
    return [item.id, { title, status: info?.status ?? "", snoozed: info?.snoozed ?? false, ...(key && states[key] !== "missing" && { key }) }];
  }));

  // A thread that has just left the live list takes a moment to look up. The picture from before stays until then.
  const [kept, keep] = useState<{ id: string; graph: RouteGraph; threads: ReadonlyMap<string, RouteThread> } | null>(null);
  if (id && graph && complete && (kept?.id !== id || kept.graph !== graph)) keep({ id, graph, threads });
  const shown = graph && complete ? { graph, threads } : graph && kept?.id === id ? kept : null;
  const problem = !readable ? "unreadable" : !file || graph && !shown ? "loading" : file.problem;
  const planned = new Set<string>(named.values());
  return { problem, ignored: plan?.ignored ?? 0, graph: shown?.graph ?? null, threads: shown?.threads ?? NO_THREADS,
    unplanned: orchestrator?.started.filter(key => {
      const shell = live.get(key);
      return shell && !planned.has(key) && !look(key, shell).over;
    }) ?? [] };
}
