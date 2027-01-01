/**
 * Start the real T3 app, routes and settings with synthetic threads for its sidebar and the board alike.
 * No environment is connected. Rename, Settle, Un-settle, Wake and Mark unread change the synthetic records only, and
 * other server actions fail. Themes are installed and selected through T3's own code.
 */
import "./i18n/initializeI18n";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import { AsyncResult, Atom } from "effect/reactivity";
import { useComposerDraftStore } from "./composerDraftStore";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { environmentPresentations, environmentSummaries } from "./state/presentation";
import { environmentProjects } from "./state/projects";
import { environmentServerConfigsAtom } from "./state/server";
import { environmentSession } from "./state/session";
import { environmentThreadShells, threadEnvironment } from "./state/threads";
import { vcsEnvironment } from "./state/vcs";
import { makeThreadFixture } from "./test-fixtures";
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
if (scenario === "?draft") {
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
  instanceId: id, driver: id, displayName, enabled: true, installed: true, status: "ready", models: [], auth: {},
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
const access = readOnly => AsyncResult.success({ authenticated: true, sessionId: "fixture",
  permissions: ["orchestration:read", ...(readOnly ? [] : ["orchestration:operate", "settings:write"])] });
const session = Atom.make(access(false)).pipe(Atom.keepAlive);
/** Whether this device may only look at threads, as T3's server decides for each connection. */
const setReadOnly = readOnly => appAtomRegistry.set(session, access(readOnly));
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
Object.assign(environmentSummaries, {
  identitiesAtom: Atom.make([{ environmentId: "local", label: "Studio Mac" }]),
  machineByIdAtom: Atom.make(new Map([["local", "laptop"]])),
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
  // As T3's server does, which leaves the rest of the thread alone.
  markUnread: command(({ threadId }) => ({ lastVisitedAt: new Date(Date.parse(
    appAtomRegistry.get(state).shells.find(shell => shell.id === threadId).latestRun.completedAt) - 1).toISOString() })),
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
  fixtureShells: shells, patchThread, setLimits, setReadOnly, setConnected, commands, lookups, updateClientSettings, applyTheme,
  selection: useThreadSelectionStore, uiState: useUiStateStore,
});
void import("./bootstrap");
