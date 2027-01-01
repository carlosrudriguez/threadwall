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
import { followMoves, rememberStarters, useOrchestratorMarks, useStarters } from "./orchestrators";
import { titles, type Lane } from "./model";
import { ageOfPlan, parsePlan, planPath, type Plan } from "./plan";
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
export type RouteThread = { key?: string; title: string; status: string; snoozed: boolean; urgent?: boolean };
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
  /** When the agent last went over the plan, as it says. */
  updated?: number | undefined;
  /** The plan may no longer be true: the orchestrator has worked on since, or the plan has no date. */
  age: "behind" | "undated" | null;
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

/** One queue for each computer, so that a slow one holds up only its own threads. */
const turns = new Map<string, Promise<void>>();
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
    const waiting = new Map<string, { id: string; thread: ScopedThreadRef }[]>();
    for (const id of fresh) {
      const thread = parseScopedThreadKey(id);
      if (thread) waiting.set(thread.environmentId, [...waiting.get(thread.environmentId) ?? [], { id, thread }]);
    }
    for (const [computer, list] of waiting) for (let start = 0; start < list.length; start += AT_ONCE) {
      const batch = list.slice(start, start + AT_ONCE);
      turns.set(computer, (turns.get(computer) ?? Promise.resolve()).then(async () => {
        const answers = await Promise.all(batch.map(async ({ id, thread }) => {
          const answer = await ask(thread);
          if (!answer?.final) until.set(id, Date.now() + AGAIN_MS);
          if (!answer) failed.add(id);
          return [id, answer ? answer.value : useAnswers.getState()[id] ?? unanswered] as const;
        }));
        useAnswers.setState(Object.fromEntries(answers));
      }));
    }
  };
  return { useAnswers, want, again };
}

/** T3's states of a run that has not ended. */
const AT_WORK = ["preparing", "queued", "starting", "running", "waiting"];
/** Where a thread goes on after it moved to another computer, which leaves a copy behind that only reads. */
const continuation = (thread: Pick<EnvironmentThreadShell, "handoff"> | undefined) => thread?.handoff?.state === "departed"
  ? scopedThreadKey(scopeThreadRef(thread.handoff.environmentId, thread.handoff.threadId)) : undefined;
/** The last of a thread's moves. */
function follow(key: string, next: (key: string) => string | undefined) {
  const passed = new Set<string>();
  for (let to: string | undefined = key; to && !passed.has(to); to = next(to)) passed.add(key = to);
  return key;
}

/** The card of the thread whose agent launched this one. The live list leaves it out. */
const launchers = lookups<string | null>(async thread => {
  const found = await askThread(thread, []);
  if (!found || found === "gone") return found && { value: null, final: false };
  const from = found.thread.launchedFrom;
  return { value: from ? scopedThreadKey(scopeThreadRef(from.environmentId ?? thread.environmentId, from.threadId)) : null, final: true };
}, null);

/** `moved` is where the thread went on, on another computer. */
type Absent = { state: WorkState; title?: string; moved?: string | undefined };
/** Threads a plan names that are not in the live list, which leaves out idle helpers and what was settled long ago. */
const absentees = lookups<Absent>(async ref => {
  const found = await askThread(ref, ["runs"]);
  if (!found || found === "gone") return found && { value: { state: "missing" }, final: false };
  const { thread, runs } = found;
  const last = runs.reduce<(typeof runs)[number] | undefined>((latest, run) => latest && latest.ordinal > run.ordinal ? latest : run, undefined);
  const over = thread.settledOverride === "settled" || thread.archivedAt != null || isDelegatedAppThread(thread) && last?.status === "completed";
  const state = over ? "settled" : !last ? "todo" : AT_WORK.includes(last.status) ? "working" : "review";
  return { value: { state, title: thread.title, moved: continuation({ handoff: thread.handoff ?? null }) }, final: over };
}, { state: "unknown" });

const keyOf = (shell: EnvironmentThreadShell) => scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id));

/** Marked threads, and those that started at least two others, now or earlier. Unfinished first, then the newest. */
export function useOrchestrators(active: boolean): Orchestrator[] {
  const shells = useQuietThreadShells();
  const marks = useOrchestratorMarks();
  const starters = useStarters();
  const projects = useProjects();
  const connected = useConnectedEnvironmentIds();
  const excluded = useUiStateStore(state => state.sidebarExcludedEnvironmentIds);
  const launchedBy = launchers.useAnswers();
  const gt = useGT();
  useEffect(() => launchers.again(), [connected]);
  useEffect(() => {
    if (!active) return;
    launchers.want(shells.filter(shell => shell.source.creationSource === "mcp" && !shell.lineage.parentThreadId && !shell.delegatedFrom
      && connected.includes(shell.environmentId)).map(keyOf));
  }, [active, shells, connected]);
  // The copy that a move leaves behind stands for the thread it goes on as, once that one is listed.
  const moves = useMemo(() => {
    const listed = new Set(shells.map(keyOf));
    return new Map(shells.flatMap(shell => { const to = continuation(shell); return to && listed.has(to) ? [[keyOf(shell), to] as const] : []; }));
  }, [shells]);
  useEffect(() => { if (active) followMoves(moves); }, [active, moves]);
  const found = useMemo(() => {
    if (!active) return [];
    const now = (key: string) => follow(key, from => moves.get(from));
    const started = new Map<string, Set<string>>();
    for (const shell of shells) {
      const { parentThreadId, relationshipToParent } = shell.lineage;
      const helper = relationshipToParent === "subagent" && parentThreadId;
      if (helper && isProviderNativeSubagentThread({ lineage: shell.lineage, creationSource: shell.source.creationSource })) continue;
      // A task given to a linked computer says itself who gave it.
      const from = helper ? scopedThreadKey(scopeThreadRef(shell.environmentId, parentThreadId))
        : shell.delegatedFrom ? scopedThreadKey(scopeThreadRef(shell.delegatedFrom.environmentId, shell.delegatedFrom.threadId)) : launchedBy[keyOf(shell)];
      if (from) started.set(now(from), (started.get(now(from)) ?? new Set()).add(now(keyOf(shell))));
    }
    const earlier = new Set(starters.map(now));
    return shells.filter(shell => shell.archivedAt == null && !excluded.includes(shell.environmentId) && !moves.has(keyOf(shell))
      && (Object.hasOwn(marks, keyOf(shell)) || earlier.has(keyOf(shell)) || (started.get(keyOf(shell))?.size ?? 0) > 1))
      .toSorted((a, b) => Number(a.settledOverride === "settled") - Number(b.settledOverride === "settled")
        || b.createdAt.localeCompare(a.createdAt))
      .map(shell => {
        const project = projects.find(p => p.environmentId === shell.environmentId && p.id === shell.projectId);
        return { id: keyOf(shell), title: shell.title, project: project?.title ?? "", folder: shell.worktreePath ?? project?.workspaceRoot ?? null,
          settled: shell.settledOverride === "settled", working: threadState(shell, undefined, gt).lane === "running",
          marked: Object.hasOwn(marks, keyOf(shell)), started: [...started.get(keyOf(shell)) ?? []] };
      });
  }, [active, shells, moves, marks, starters, projects, excluded, launchedBy, gt]);
  useEffect(() => rememberStarters(found.flatMap(({ id, marked, started }) => !marked && started.length > 1 ? [id] : [])), [found]);
  return found;
}

type PlanFile = { problem: "none" | "broken" | "unreadable" | null; plan: Plan | null };
const usePlans = create<Readonly<Record<string, PlanFile>>>()(() => ({}));
const lastRead = new Map<string, number>();
/** When each orchestrator last finished a turn, as T3's record of it goes when the next turn starts. */
const useFinishes = create<Readonly<Record<string, number>>>()(() => ({}));

/** A later read that fails keeps the plan from before, and so does one that finds no file, as T3 removes idle worktrees. */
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
  usePlans.setState(state => ({ [id]: { problem, plan: plan ?? state[id]?.plan ?? null } }));
}

const NO_THREADS: ReadonlyMap<string, RouteThread> = new Map();

/**
 * Where each thread of a plan runs, by its id there, and which to look up. A plan names threads by id alone: most run
 * beside the orchestrator, and others on a linked computer. One that has moved is found where it went on.
 */
function locate(plan: Plan | null, environmentId: string | null, connected: readonly string[], live: ReadonlyMap<string, EnvironmentThreadShell>,
  absent: Readonly<Record<string, Absent>>) {
  const places: { name: string; key: string; other?: Absent | undefined }[] = [];
  const unlisted: string[] = [];
  const last = (key: string) => follow(key, from => live.has(from) ? continuation(live.get(from)) : absent[from]?.moved);
  for (const name of new Set(plan?.items.map(item => item.thread))) {
    if (!name || !environmentId) continue;
    const home = `${environmentId}:${name}`;
    const linked = connected.filter(other => other !== environmentId).map(other => `${other}:${name}`);
    const listed = [home, ...linked].find(key => live.has(key));
    const gone = !listed && absent[home]?.state === "missing";
    if (!listed) unlisted.push(home, ...gone ? linked : []);
    const found = gone && linked.find(key => absent[key] && absent[key].state !== "missing" && absent[key].state !== "unknown");
    const start = listed ?? (found || home);
    const key = last(start);
    if (live.has(key)) {
      places.push({ name, key });
      continue;
    }
    if (key !== start) unlisted.push(key);
    // Until every computer has said that it lacks the thread, nobody knows.
    const unsure = gone && !found && linked.some(other => absent[other]?.state !== "missing");
    places.push({ name, key, other: unsure ? { state: "unknown" } : absent[key] });
  }
  return { places, unlisted };
}

/**
 * The route of one orchestrator. Reads its plan only while `reading`, again when its thread changes. `moved` says where
 * the user has put cards on the board, by card, if that is not where T3's state would.
 */
export function useRoute(orchestrator: Orchestrator | null, reading: boolean, moved: ReadonlyMap<string, Lane>): RouteState {
  const gt = useGT();
  const id = orchestrator?.id ?? null;
  const folder = orchestrator?.folder ?? null;
  const thread = useMemo(() => id === null ? null : parseScopedThreadKey(id), [id]);
  const environmentId = thread?.environmentId ?? null;
  const denied = useEnvironmentScopeDenied(environmentId, AuthFilesystemReadScope);
  const connected = useConnectedEnvironmentIds();
  const online = connected.includes(environmentId!);
  const shell = useThreadShell(thread);
  const updated = shell?.updatedAt;
  // While it is at work again, its last finished turn still counts.
  const before = useFinishes(state => id === null ? undefined : state[id]);
  const ended = shell?.latestRun?.completedAt ? Date.parse(shell.latestRun.completedAt) : undefined;
  const finished = ended ?? before;
  useEffect(() => { if (id && ended !== undefined) useFinishes.setState({ [id]: ended }); }, [id, ended]);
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
  const { places, unlisted } = useMemo(() => locate(plan, environmentId, connected, live, absent), [plan, environmentId, connected, live, absent]);
  const away = JSON.stringify(unlisted);
  useEffect(() => { if (online) absentees.again(); }, [online, connected]);
  useEffect(() => { if (reading && online) absentees.want(JSON.parse(away) as string[]); }, [reading, online, away, updated]);

  const look = (key: string, shell: EnvironmentThreadShell) => {
    const seen = threadState(shell, resolveThreadLastVisitedAt(shell.lastVisitedAt, visits[key]), gt);
    // T3 hides an idle helper, so nobody could settle one. Its result goes to the orchestrator.
    const over = seen.lane === "done" || shell.archivedAt != null || seen.lane === "review" && !seen.urgent
      && isDelegatedAppThread(shell.source) && shell.latestRun?.status === "completed";
    return { ...seen, over };
  };
  // Without a prototype, as an agent can name anything as a thread.
  const states: Record<string, WorkState> = Object.create(null);
  /** By the id in the plan, as `states`. */
  const known = new Map<string, RouteThread>();
  const put: string[] = [];
  let complete = true;
  for (const { name, key, other } of places) {
    const shell = live.get(key);
    if (shell) {
      const { lane, status, urgent, over } = look(key, shell);
      // The board lets only quiet threads move, between these two columns. What T3 has settled is over wherever it lies.
      const place = over ? undefined : moved.get(key);
      const at = place ?? lane;
      states[name] = over ? "settled" : at === "running" ? "working" : at === "review" ? "review" : "todo";
      if (place) put.push(name);
      known.set(name, { key, title: shell.title, snoozed: effectiveSnoozed(shell, { now }),
        status: place ? `Moved to ${titles[place]}` : lane === "review" && !urgent ? gt`Review` : status,
        ...(lane === "review" && urgent && { urgent }) });
    } else if (other) {
      states[name] = other.state;
      const status = other.state === "missing" ? gt`Thread not found` : other.state === "unknown" ? gt`Could not be checked`
        : other.state === "working" ? gt`Working` : gt`Review`;
      known.set(name, { ...(other.state !== "missing" && { key }), title: other.title ?? "", status, snoozed: false });
    } else complete = false;
  }

  // The graph is worked out again only when a state changes, not on every update of a thread.
  const summary = JSON.stringify([states, put]);
  const graph = useMemo(() => {
    if (!plan) return null;
    const [stateOf, aside] = JSON.parse(summary) as [Record<string, WorkState>, string[]];
    return buildRoute(joinWork(nameAreas(plan.items), name => stateOf[name] ?? "missing", name => aside.includes(name)));
  }, [plan, summary]);
  const uses = new Map<string, number>();
  plan?.items.forEach(({ thread: name }) => { if (name) uses.set(name, (uses.get(name) ?? 0) + 1); });
  const threads = new Map<string, RouteThread>(plan?.items.map(item => {
    const info = item.thread ? known.get(item.thread) : undefined;
    // Items that share a thread keep their own names, as its title cannot tell them apart.
    return [item.id, { status: "", snoozed: false, ...info, title: info?.title && uses.get(item.thread!) === 1 ? info.title : item.title }];
  }));

  // A thread that has just left the live list takes a moment to look up. The picture from before stays until then.
  const [kept, keep] = useState<{ id: string; graph: RouteGraph; threads: ReadonlyMap<string, RouteThread> } | null>(null);
  if (id && graph && complete && (kept?.id !== id || kept.graph !== graph)) keep({ id, graph, threads });
  const shown = graph && complete ? { graph, threads } : graph && kept?.id === id ? kept : null;
  const problem = !readable ? "unreadable" : !file || graph && !shown ? "loading" : file.problem;
  const planned = new Set(places.map(({ key }) => key));
  return { problem, ignored: plan?.ignored ?? 0, updated: plan?.updated, age: plan && ageOfPlan(plan, finished), graph: shown?.graph ?? null, threads: shown?.threads ?? NO_THREADS,
    unplanned: orchestrator?.started.filter(key => {
      const shell = live.get(key);
      return shell && !planned.has(key) && !look(key, shell).over;
    }) ?? [] };
}
