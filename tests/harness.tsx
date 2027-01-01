/**
 * Start the real T3 app, routes and settings with synthetic threads for its sidebar and the board alike.
 * No environment is connected. Rename, Settle, Un-settle, Wake and Mark unread change the synthetic records only, and
 * other server actions fail. Messages sent from the composer are only recorded, and with ?agents its threads can
 * be written to. Themes are installed and selected through T3's own code.
 */
import "./i18n/initializeI18n";
import { OrchestrationV2GetThreadProjectionError } from "@t3tools/contracts/orchestrationV2";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@t3tools/client-runtime/state/threads";
import { projectComposerContextForProvider } from "@t3tools/shared/composerContextReferences";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { draftFanoutSelectionsAtom } from "./components/chat/chatViewSend";
import { useComposerDraftStore } from "./composerDraftStore";
import { environmentCatalog } from "./connection/catalog";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { environmentPresentations, environmentSummaries } from "./state/presentation";
import { environmentProjects, projectEnvironment } from "./state/projects";
import { environmentServerConfigsAtom, serverEnvironment } from "./state/server";
import { environmentSession } from "./state/session";
import { environmentThreadShells, threadEnvironment } from "./state/threads";
import { vcsEnvironment } from "./state/vcs";
import { makeThreadFixture, makeThreadProjectionFixture } from "./test-fixtures";
import { updateClientSettings } from "./hooks/useSettings";
import { setAppearanceMode, setTheme } from "./hooks/useTheme";
import { installCustomTheme, parseThemeFile, removeCustomTheme } from "./themePalette";
import { useThreadSelectionStore } from "./threadSelectionStore";
import { useUiStateStore } from "./uiStateStore";

const icons = [
  { kind: "emoji", emoji: "🍊" }, { kind: "monogram", text: "AS", color: "violet" },
  { kind: "lucide", name: "leaf", color: "green" },
];
const projects = ["Orchard", "Atlas Studio", "Field notes"].map((title, i) => ({
  title, id: "p" + i, environmentId: "local", workspaceRoot: "/work/p" + i, scripts: [], archivedAt: null,
  projectIcon: icons[i],
}));
const tasks = [
  ["Plan the winter collection", "todo", "Draft the collection outline and review the imagery."],
  ["Check invoice totals", "todo", "Compare the three reports before month end."],
  ["Polish the date picker", "running", "Checking keyboard navigation and the new focus states."],
  ["Prepare the weekly digest", "running", "Organising notes from the last seven days."],
  ["Publish the new gallery", "approval", "The gallery is ready for your approval."],
  ["Select the launch date", "input", "Would you prefer Thursday or Friday?"],
  ["Review the import", "unread", "All 238 entries were imported successfully."],
  ["Repair the export", "done", "The export now preserves the original time zone."],
  ["Verify image sizes", "done", "All thumbnails fit their containers."],
  ["Hidden thread", "archive", "Archived"],
];
const epoch = Number(sessionStorage.getItem("epoch")) || Date.now();
sessionStorage.setItem("epoch", String(epoch));
const shells = tasks.map(([title, state, text], i) => {
  const updatedAt = new Date(epoch - (i + 1) * 183000).toISOString();
  const fixture = makeThreadFixture({
    title, environmentId: "local", id: "t" + i, projectId: projects[i % 3].id,
    updatedAt, branch: i % 3 ? "main" : null,
    archivedAt: state === "archive" ? updatedAt : null,
    hasPendingApprovals: state === "approval", hasPendingUserInput: state === "input",
    providerInstanceId: i % 2 ? "claudeAgent" : "codex",
    pinnedAt: i === 1 ? updatedAt : null,
    runningSubagentCount: i === 2 ? 2 : 0,
    issues: i === 2 ? [{ tracker: "github", host: "github.com", scope: "orchard/web", key: "31", projectId: "p2",
      url: "https://github.com/orchard/web/issues/31", source: "manual", linkedAt: updatedAt,
      displayKey: "#31", title: "Focus is lost" }] : [],
    pullRequests: i === 8 ? [{ host: "github.com", repository: "orchard/web", number: 42,
      url: "https://github.com/orchard/web/pull/42", source: "created", linkedAt: updatedAt, stack: null,
      snapshot: { state: "open", title: "Verify image sizes", headBranch: "main", baseBranch: "main", isDraft: false,
        updatedAt, syncedAt: updatedAt } }] : [],
    runtime: state === "running" ? { status: "running", activeRunId: "r" + i, providerInstanceId: i % 2 ? "claudeAgent" : "codex" } : null,
    latestRun: ["unread", "done"].includes(state) ? { runId: "r" + i, status: "completed", completedAt: updatedAt }
      : state === "running" ? { runId: "r" + i, status: "running", startedAt: updatedAt, completedAt: null } : null,
    // T3 keeps visits on the device for a thread whose server has never reported one.
    lastVisitedAt: state === "unread" ? "2021-01-01T00:00:00Z" : i === 7 ? undefined : updatedAt,
  });
  return { ...fixture, source: { ...fixture.source, latestVisibleMessage: { text } } };
});
const scenario = location.search.replace(/=$/, "");
if (scenario === "?projects") {
  shells[3].projectId = "p1";
  projects[1].archivedAt = new Date(epoch).toISOString();
  projects[2].title = projects[0].title;
  projects[0].workspaceRoot = "/work/north";
  projects[2].workspaceRoot = "/work/south";
  shells[0].handoff = { state: "departed", environmentId: "local", threadId: "t2" };
  shells[6].settledOverride = "settled";
  shells[8].snoozedUntil = new Date(epoch - 1000).toISOString();
}
if (scenario === "?many" || scenario === "?new") {
  for (let i = 0; i < 55; i++) {
    const id = "u" + i;
    shells.push({ ...shells[4], id, title: "Approval " + i, worktreePath: "/work/tree-" + i, source: { ...shells[4].source, id } });
  }
  if (scenario === "?new") {
    shells.push({ ...shells[4], id: "fresh", title: "New decision", updatedAt: new Date(epoch).toISOString() });
  }
}
if (scenario === "?large") {
  // Finished, read and never settled, which is what a long-used T3 has most of.
  for (let i = 0; i < 250; i++) {
    const [id, at] = ["v" + i, new Date(epoch - (i + 20) * 183000).toISOString()];
    shells.push({ ...shells[7], id, title: "Result " + i, updatedAt: at, lastVisitedAt: at, worktreePath: "/work/tree-" + i,
      latestRun: { ...shells[7].latestRun, runId: "r" + id, completedAt: at }, source: { ...shells[7].source, id } });
  }
}
// Orchestrators and their threads, as the map suite describes them before the page loads.
const records = new Map();
if (scenario === "?map") {
  const like = { todo: 0, running: 3, approval: 4, unread: 6, done: 7, settled: 7 };
  for (const { id, title, state = "done", from, project = "p0", subagent, gone, ...more } of JSON.parse(sessionStorage.getItem("fleet") ?? "[]")) {
    const base = shells[like[state]];
    const lineage = { parentThreadId: subagent ? from : null, relationshipToParent: subagent ? "subagent" : null, rootThreadId: from ?? id };
    const source = { ...base.source, id, lineage, creationSource: subagent ?? (from ? "mcp" : "web") };
    const settled = state === "settled" ? { settledOverride: "settled", settledAt: base.updatedAt } : {};
    const at = more.environmentId ?? "local";
    const shell = { ...base, id, title, projectId: project, pinnedAt: null, lineage, source, createdAt: new Date(epoch - (records.size + 1) * 60000).toISOString(), ...settled, ...more };
    records.set(at + ":" + id, { thread: { ...makeThreadProjectionFixture().thread, id, title, lineage, settledOverride: shell.settledOverride, archivedAt: shell.archivedAt, handoff: shell.handoff,
      ...(from && !subagent && { launchedFrom: { threadId: from, environmentId: "local" } }) }, runs: shell.latestRun ? [{ ordinal: 1, status: shell.latestRun.status }] : [] });
    if (!gone) shells.push(shell);
  }
}
const agents = scenario === "?agents";
if (scenario === "?draft" || agents) {
  const draft = { environmentId: "local", projectId: "p0", threadId: "draft-thread",
    logicalProjectKey: "local:p0", runtimeMode: "full-access", interactionMode: "default",
    branch: null, worktreePath: null, envMode: "local", startFromOrigin: false,
    createdAt: new Date(epoch - 3600000).toISOString(), promotedTo: null };
  useComposerDraftStore.setState({ draftThreadsByThreadKey: { example: draft } });
  window.editDraft = prompt => useComposerDraftStore.getState().setPrompt("example", prompt);
  window.selectDraftModel = selection => useComposerDraftStore.getState().setModelSelection("example", selection);
  window.editDraft("First draft");
  useComposerDraftStore.getState().setPrompt({ environmentId: "local", threadId: "t7" }, "Private reply");
}

const state = Atom.make({ shells, serial: 0 }).pipe(Atom.keepAlive);
/** Changes one synthetic thread, or removes it when `patch` is null, as an update from its server would. */
const patchThread = (id, patch) => appAtomRegistry.set(state, {
  serial: appAtomRegistry.get(state).serial + 1,
  shells: appAtomRegistry.get(state).shells.flatMap(shell =>
    shell.id !== id ? [shell] : patch ? [{ ...shell, ...patch }] : []),
});
const providers = [["codex", "Codex"], ["claudeAgent", "Claude"]].map(([id, displayName]) => ({
  instanceId: id, driver: id, displayName, enabled: true, installed: true, status: "ready", auth: {}, slashCommands: [], skills: [],
  models: agents ? ["one", "two"].map(slug => ({ slug: id + "-" + slug, name: displayName + " " + slug, isCustom: false, capabilities: null })) : [],
  usageLimits: { checkedAt: new Date(epoch).toISOString(), windows: [
    ...(id === "codex" ? [{ id: "primary", label: "Session", kind: "session", usedPercent: 75,
      resetsAt: new Date(epoch + 3600000).toISOString() }] : []),
    { id: "secondary", label: "Weekly", kind: "weekly", usedPercent: id === "codex" ? 30 : 90,
      resetsAt: new Date(epoch + 259200000).toISOString() },
  ] },
}));
const liveProviders = Atom.make(new Map([["local", providers]])).pipe(Atom.keepAlive);
const setLimits = (id, windows) => appAtomRegistry.set(liveProviders, new Map([["local",
  appAtomRegistry.get(liveProviders).get("local").map(provider => provider.instanceId !== id ? provider :
    { ...provider, usageLimits: windows && { checkedAt: new Date().toISOString(), windows } }),
]]));
const shellList = Atom.make(get => get(state).shells);
const shellOf = Atom.family(id => Atom.make(get => get(state).shells.find(shell => shell.id === id) ?? null));
const projectList = Atom.make(projects);
const projectOf = Atom.family(id => Atom.make(projects.find(project => project.id === id) ?? null));
const access = (readOnly, files = true) => AsyncResult.success({ authenticated: true, sessionId: "fixture",
  permissions: ["orchestration:read", ...(files ? ["filesystem:read"] : []), ...(readOnly ? [] : ["orchestration:operate", "settings:write"])] });
const session = Atom.make(access(false)).pipe(Atom.keepAlive);
/** Whether this device may only look at threads, and read files, as T3's server decides for each connection. */
const setReadOnly = (readOnly, files) => appAtomRegistry.set(session, access(readOnly, files));
// T3 reads these on each use, so its own sidebar, rows, menus and the board all see the same records.
Object.assign(environmentThreadShells, {
  visibleThreadShellsAtom: shellList, quietThreadShellsAtom: shellList, threadShellAtom: ref => shellOf(ref.threadId),
});
Object.assign(environmentProjects, { projectsAtom: projectList, projectAtom: ref => projectOf(ref.projectId) });
const configs = new Map([["local", { settings: DEFAULT_SERVER_SETTINGS, environment: { capabilities: {} } }]]);
const serverConfigs = Atom.make(configs).pipe(Atom.keepAlive);
/** Whether T3 has the configuration of this server, without which its menus offer no settling. */
const setConnected = connected => appAtomRegistry.set(serverConfigs, connected ? configs : new Map());
Object.assign(environmentPresentations, {
  serverConfigsAtom: serverConfigs,
  providersByEnvironmentAtom: liveProviders,
});
const reachable = ["local", ...(shells.some(shell => shell.environmentId === "away") ? ["away"] : [])];
const connectedIds = Atom.make(reachable).pipe(Atom.keepAlive);
/** Whether this computer can be reached at all. */
const setOnline = online => appAtomRegistry.set(connectedIds, online ? reachable : []);
Object.assign(environmentSummaries, {
  identitiesAtom: Atom.make([{ environmentId: "local", label: "Studio Mac" }]),
  machineByIdAtom: Atom.make(new Map([["local", "laptop"]])),
  connectedEnvironmentIdsAtom: connectedIds,
});
const sessionOf = environmentSession.sessionStateAtom;
Object.assign(environmentSession, { sessionStateAtom: id => id === "local" ? session : sessionOf(id) });
const registryGet = appAtomRegistry.get.bind(appAtomRegistry);
appAtomRegistry.get = atom => registryGet(atom === environmentServerConfigsAtom ? serverConfigs : atom);
/**
 * T3's own handlers check, confirm and report. Only their last step to a server is replaced. As T3 does, `early`
 * shows at once and goes away if the server refuses. `window.hold` delays the answer.
 */
const commands = [];
const command = (patch, early = () => ({})) => ({ label: "fixture", run: (_, { input }) => Effect.promise(async () => {
  commands.push(input);
  const [now, before] = [new Date().toISOString(), appAtomRegistry.get(state).shells.find(shell => shell.id === input.threadId)];
  const shown = early(input, now);
  patchThread(input.threadId, shown);
  await window.hold;
  if (window.refuse) {
    patchThread(input.threadId, Object.fromEntries(Object.keys(shown).map(key => [key, before[key]])));
    throw new Error("Refused");
  }
  patchThread(input.threadId, patch(input, new Date().toISOString()));
  return { sequence: commands.length };
}) });
Object.assign(threadEnvironment, {
  updateMetadata: command(({ title }) => ({ title })),
  settle: command((_, now) => ({ settledAt: now, updatedAt: now }),
    (_, now) => ({ settledOverride: "settled", settledAt: now, pinnedAt: null })),
  unsettle: command((_, now) => ({ settledAt: null, updatedAt: now }), ({ restoreUnsettledAt }, now) => ({
    settledOverride: "active", settledAt: null, unsettledAt: restoreUnsettledAt === undefined ? now : restoreUnsettledAt })),
  unsnooze: command(() => ({ snoozedUntil: null, snoozedAt: null })),
  respondToApproval: command(() => ({ approval: null })),
  // As T3's server does, which leaves the rest of the thread alone.
  markUnread: command(({ threadId }) => ({ lastVisitedAt: new Date(Date.parse(
    appAtomRegistry.get(state).shells.find(shell => shell.id === threadId).latestRun.completedAt) - 1).toISOString() })),
});
/** Every message the composer sends, in order. A new thread joins the others once its server has accepted it. */
const sent = [];
threadEnvironment.startTurn = { label: "fixture", run: (_, { input }) => Effect.promise(async () => {
  sent.push(input);
  await window.hold;
  if (window.refuse) throw new Error("Refused");
  const created = input.bootstrap?.createThread;
  const at = new Date().toISOString();
  if (created) appAtomRegistry.set(state, { serial: appAtomRegistry.get(state).serial + 1, shells: [...appAtomRegistry.get(state).shells,
    makeThreadFixture({ ...created, environmentId: "local", id: input.threadId, updatedAt: at, lastVisitedAt: at })] });
  // T3 takes no other message until a run answers this one.
  const [runId, time] = ["sent" + sent.length, DateTime.makeUnsafe(at)];
  patchThread(input.threadId, { latestRun: { runId, status: "completed", requestedAt: at, startedAt: at, completedAt: at },
    runs: [{ id: runId, threadId: input.threadId, ordinal: sent.length, providerInstanceId: input.modelSelection.instanceId,
      modelSelection: input.modelSelection, userMessageId: input.message.messageId, status: "completed", requestedAt: time,
      startedAt: time, completedAt: time }] });
  return { sequence: sent.length };
}) };
// A conversation with no messages, so T3 draws its own composer below it. build-harness.mjs asks for it.
// With `approval`, its agent waits for one that takes feedback, as Claude's does.
const request = id => ({ id, kind: "command", status: "pending", responseCapability: { type: "live", supportsFeedback: true },
  createdAt: DateTime.makeUnsafe(epoch), resolvedAt: null });
const conversation = Atom.family(id => Atom.make(get => {
  const shell = get(shellOf(id));
  const { thread, ...rest } = makeThreadProjectionFixture();
  return AsyncResult.success({ ...EMPTY_ENVIRONMENT_THREAD_STATE, ...(shell && { status: "live",
    data: Option.some({ ...rest, runs: shell.runs ?? [], runtimeRequests: shell.approval ? [request(shell.approval)] : [], thread: { ...thread, id, projectId: shell.projectId, title: shell.title, runtimeMode: shell.runtimeMode } }) }) });
}));
/** Chooses several models for a new thread, or one again with null, as T3's model picker does. */
const selectModels = (id, models) => appAtomRegistry.set(draftFanoutSelectionsAtom("local:" + id), models);
if (agents) {
  window.fixtureThread = (_, id) => conversation(id);
  // T3 sends nothing to a server it is not connected to.
  const connection = { phase: "connected", error: null, traceId: null };
  const target = { _tag: "BearerConnectionTarget", connectionId: "local", environmentId: "local", label: "Studio Mac" };
  const presentation = { entry: { target, profile: Option.none(), enabled: true }, connection, serverConfig: null, refusedRouteIds: [] };
  const of = value => { const [known, other] = [Atom.make(value), Atom.make(null)]; return id => id === "local" ? known : other; };
  serverEnvironment.providersValueAtom = of(providers);
  const catalog = appAtomRegistry.get(environmentCatalog.catalogValueAtom);
  environmentCatalog.catalogValueAtom = Atom.make({ ...catalog, entries: new Map([["local", presentation.entry]]) });
  Object.assign(environmentPresentations, { presentationAtom: of(presentation), connectionAtom: of(connection),
    connectionPhaseAtom: of("connected"), presentationsAtom: Atom.make(new Map([["local", presentation]])) });
}
// The files and threads the map asks a server for. `reads` and `asked` list every request. `window.failing` makes
// the server fail to look a thread up, which says nothing about the thread. `sessionStorage.slow` names a computer that never answers.
const plans = JSON.parse(sessionStorage.getItem("plans") ?? "{}");
const [reads, asked] = [[], []];
const answerTo = Atom.family(key => Atom.make(Effect.suspend(() => {
  const { path, id, at } = JSON.parse(key);
  if (path) {
    reads.push(path);
    return Effect.succeed({ contents: plans[path] ?? "", truncated: false, exists: path in plans });
  }
  asked.push(at === "local" ? id : at + "/" + id);
  if (sessionStorage.getItem("slow") === at) return Effect.never;
  const failed = cause => Effect.fail(new OrchestrationV2GetThreadProjectionError({ threadId: id, message: "Failed to load " + id, cause }));
  if (window.failing) return failed(new Error("The database is busy"));
  const record = records.get(at + ":" + id);
  return record ? Effect.succeed(record) : failed(Object.assign(new Error("No thread"), { name: "ProjectionStoreThreadNotFoundError" }));
}).pipe(Effect.delay("5 millis"))));
projectEnvironment.readFile = ({ input }) => answerTo(JSON.stringify({ path: input.cwd + "/" + input.relativePath }));
// Loaded last, as the board counts any change to a draft from then on as an edit.
void import("./threadwall/useRoutes").then(({ routeQueries }) => {
  routeQueries.thread = ({ environmentId, input }) => answerTo(JSON.stringify({ id: input.threadId, at: environmentId }));
  return import("./bootstrap");
});
let installed = null;
/** Installs and selects a theme file as Settings does. Without one, returns to T3's stock look. */
const applyTheme = (file, appearance) => {
  if (installed) removeCustomTheme(installed);
  installed = file && installCustomTheme(parseThemeFile(file)).id;
  return setTheme(installed ?? "system") && setAppearanceMode(appearance);
};
// Every live Git lookup a row or card asks for, by folder.
const { branch } = vcsEnvironment;
const lookups = new Set();
vcsEnvironment.branch = target => { lookups.add(target.input.cwd); return branch(target); };
Object.assign(window, {
  fixtureShells: shells, patchThread, setLimits, setReadOnly, setConnected, setOnline, plans, reads, asked, commands, sent, selectModels, lookups, projectComposerContextForProvider, updateClientSettings, applyTheme,
  selection: useThreadSelectionStore, uiState: useUiStateStore,
});
