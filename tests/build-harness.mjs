/**
 * Build the test entry, open a compiled T3 build in isolated headless Chrome and tell its two full-window layouts apart.
 * The entry bundles the whole app with synthetic board data and the pinned T3 toolchain. Playwright answers every
 * request from disk at T3's hosted address, so no server or network is involved.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";

export const origin = "https://app.t3.codes";
const mod = process.platform === "darwin" ? "Meta" : "Control";
export const shortcut = mod + "+Alt+k";
export const onwardKey = mod + "+Alt+j";
export const paletteKey = mod + "+k";
export const sidebarKey = mod + "+b";
export const nextThreadKey = mod + "+Shift+]";
const SIDEBAR_KEY = "chat_thread_sidebar_open";

/** Restores all source inputs even if Vite reports a compilation error. */
export function buildHarness(root) {
  const cwd = join(root, "apps/web");
  const page = join(cwd, "index.html");
  const entry = join(cwd, "src/threadwall-harness.tsx");
  const hook = join(cwd, "src/threadwall/useThreadwall.ts");
  const html = readFileSync(page, "utf8");
  const source = readFileSync(hook, "utf8");
  const threads = join(cwd, "src/state/threads.ts");
  const details = readFileSync(threads, "utf8");
  const harness = readFileSync(new URL("./harness.tsx", import.meta.url));
  writeFileSync(entry, harness, { flag: "wx" });
  try {
    const inject = (text, from, to) => {
      if (text.split(from).length !== 2) throw new Error("Fixture mismatch " + from);
      return text.replace(from, to);
    };
    writeFileSync(hook, inject(source, "void newThread.handleNewThread(ref)",
      "{ window.createdProject = ref.projectId; void newThread.handleNewThread(ref); }"));
    writeFileSync(threads, inject(details, "const environmentThreads = createEnvironmentThreadStateAtoms(connectionAtomRuntime);",
      "const served = createEnvironmentThreadStateAtoms(connectionAtomRuntime);\nconst environmentThreads: typeof served = " +
      "{ stateAtom: (env, id) => (window as any).fixtureThread?.(env, id) ?? served.stateAtom(env, id) };"));
    writeFileSync(page, inject(html, 'src="/src/bootstrap.ts"', 'src="/src/threadwall-harness.tsx"'));
    execFileSync("pnpm", ["exec", "vp", "build", "--outDir", "dist-qa"], { cwd, stdio: "inherit" });
  } finally {
    writeFileSync(hook, source);
    writeFileSync(threads, details);
    writeFileSync(page, html);
    unlinkSync(entry);
  }
}

export async function openApp(root, dist) {
  const { chromium } = createRequire(join(root, "apps/web/package.json"))("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: true, ignoreDefaultArgs: ["--hide-scrollbars"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, serviceWorkers: "block" });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.stack); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const name = route.request().isNavigationRequest() ? "/index.html" : decodeURIComponent(url.pathname);
    const file = resolve(dist, "." + name);
    if (file.startsWith(dist + sep) && existsSync(file) && statSync(file).isFile()) {
      return route.fulfill({ path: file });
    }
    return route.fulfill({ status: 404, body: "Offline" });
  });
  return { browser, page, errors };
}

const read = page => page.evaluate(key => {
  const box = selector => {
    const shown = [...document.querySelectorAll(selector)].filter(n => n.checkVisibility() && n.getClientRects().length);
    const { left, right, width, height } = shown[0]?.getBoundingClientRect() ?? {};
    return shown.length ? { count: shown.length, left, right, width, height } : null;
  };
  const board = document.querySelector(".kb-root");
  return {
    window: { width: innerWidth, height: innerHeight },
    board: box(".kb-root"),
    boardInert: !!board?.inert,
    pages: box("main"),
    sidebar: box("[data-app-sidebar]"),
    gap: box('[data-slot="sidebar-gap"]')?.width ?? 0,
    openers: box('[data-sidebar="trigger"], [data-slot="sidebar-restore-handle"], [data-sidebar="rail"]')?.count ?? 0,
    thread: box("[data-chat-header]:not(.kb-root *), [data-right-panel-tabbar], [data-testid='composer-editor'], .kb-back"),
    back: box(".kb-back button"),
    saved: localStorage.getItem(key),
  };
}, SIDEBAR_KEY);

/** The board covers the window, with no sidebar, reserved width, toggle or conversation. */
export async function boardFills(page) {
  await page.waitForFunction(() => document.querySelector(".kb-root")?.checkVisibility());
  const view = await read(page);
  assert.deepEqual([view.board.left, view.board.width, view.board.height], [0, view.window.width, view.window.height]);
  assert.equal(view.pages.count, 1);
  assert.deepEqual([view.sidebar, view.gap, view.openers, view.thread], [null, 0, 0, null]);
  return view;
}

/** T3's sidebar and conversation cover the window, with nothing of the board but the way back. */
export async function threadFills(page, { threadwall = true } = {}) {
  await page.waitForFunction(() => !document.querySelector(".kb-root")?.checkVisibility() &&
    document.querySelector("[data-app-sidebar]")?.checkVisibility());
  const view = await read(page);
  assert.equal(view.board, null);
  assert.equal(view.boardInert, threadwall);
  assert.ok(view.sidebar.width >= 200 && view.openers > 0, "T3 sidebar is missing");
  assert.equal(view.pages.count, 1);
  assert.ok(Math.abs(view.pages.left - view.sidebar.right) <= 1, "Conversation does not start at the sidebar");
  assert.equal(view.pages.right, view.window.width);
  assert.equal(!!view.back, threadwall);
  return view;
}

/** A short scroll reveals only its own thumb, without moving the edges of the cards. */
export async function scrollbarTest(page, selector, colour) {
  const card = page.locator('[data-lane="review"] .kb-card').first();
  const width = async () => (await card.boundingBox()).width;
  const before = await width();
  const check = active => page.waitForFunction(([target, visible, expected]) => {
    const thumb = node => getComputedStyle(node, "::-webkit-scrollbar-thumb").backgroundColor;
    const ink = expected ?? thumb(document.querySelector(".kb-search"));
    const clear = "rgba(0, 0, 0, 0)";
    return ink !== clear && [...document.querySelectorAll(".kb-list, .kb-board")].every(node =>
      thumb(node) === (visible && node.matches(target) ? ink : clear));
  }, [selector, active, colour]);
  await check(false);
  await page.locator(selector).evaluate(node => {
    if (node.matches(".kb-board")) node.scrollBy(node.clientWidth, 0);
    else node.scrollBy(0, node.scrollTop ? -30 : 30);
  });
  await check(true);
  assert.equal(await width(), before);
  await check(false);
  assert.equal(await width(), before);
}

/** The same synthetic provider push updates both the header ring and the open limit details. */
export async function providerUsageTest(page, scenario) {
  await scenario("usage");
  const usage = page.locator(".kb-usage");
  const codex = usage.getByRole("button", { name: /^Codex/ });
  const claude = usage.getByRole("button", { name: /^Claude/ });
  const popup = page.locator(".kb-limits");
  // T3 keeps the previous popup in the DOM while it fades out on a quick focus change.
  const closed = () => page.waitForFunction(() => !document.querySelector(".kb-limits"));
  const read = async (button, tone, left) => {
    await button.locator('[data-allowance="' + tone + '"]').waitFor();
    assert.ok((await button.getAttribute("aria-label")).endsWith(left + "% left"));
  };
  await read(codex, "warning", 25);
  await read(claude, "critical", 10);
  await codex.hover();
  await popup.getByText("25% left").waitFor();
  assert.match(await popup.innerText(), /Resets in/i);
  assert.equal(await popup.locator("rect[width='70%']").count(), 1);
  const push = left => page.evaluate(value => window.setLimits("codex", value === null ? undefined : [
    { id: "primary", kind: "session", label: "Session", usedPercent: 15 },
    { id: "secondary", kind: "weekly", label: "Weekly", usedPercent: 100 - value },
    { id: "individual", kind: "other", label: "Credits", usedPercent: 100 },
    { id: "excluded", kind: "weekly", label: "Other model", usedPercent: 100, modelIds: ["absent"] },
  ]), left);
  for (const [left, tone] of [[26, "normal"], [11, "warning"], [0, "critical"]]) {
    await push(left);
    await popup.getByText(left + "% left", { exact: true }).waitFor();
    await read(codex, tone, left);
    assert.equal(await popup.locator("[data-allowance]").count(), 2);
  }
  await push(null);
  await popup.getByText("Usage unavailable").waitFor();
  assert.equal(await codex.locator("[data-allowance]").count(), 0);
  await page.mouse.move(1, 1);
  await closed();
  await codex.focus();
  await codex.press("Tab");
  await popup.getByText("Weekly").waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".kb-limits").length === 1);
  assert.equal(await claude.evaluate(node => node === document.activeElement), true);
  assert.equal(await popup.getByText("Session").count(), 0);
  await page.keyboard.press("Escape");
  await closed();
  const search = page.locator(".kb-search input");
  await search.fill("No cards match this query");
  await page.locator(".kb-card").first().waitFor({ state: "hidden" });
  assert.equal(await usage.getByRole("button").count(), 2);
  await search.fill("");
  await page.evaluate(() => window.setLimits("codex", [
    { id: "primary", kind: "session", label: "Session", usedPercent: 90,
      resetsAt: new Date(Date.now() - 60000).toISOString() },
  ]));
  await codex.click();
  await popup.getByText("Waiting for updated limits").waitFor();
  await page.evaluate(() => window.setLimits("codex", [
    { id: "primary", kind: "session", label: "Session", usedPercent: 50 },
  ]));
  await popup.getByText("50% left").waitFor();
  assert.equal(await popup.getByText("Weekly").count(), 0);
  await page.keyboard.press("Escape");
  await page.mouse.move(1, 1);
  const approvals = page.locator(".kb-filters button").filter({ hasText: "Approvals" });
  await approvals.click();
  await page.waitForFunction(() => document.querySelectorAll(".kb-card").length === 1);
  assert.equal(await usage.getByRole("button").count(), 2);
  await approvals.click();

  // Leave one Claude thread in To do and one Codex run. A shared runtime needs only one ring.
  await page.evaluate(() => {
    for (const { id } of window.fixtureShells) if (id !== "t1" && id !== "t2") window.patchThread(id, null);
    window.patchThread("t2", { runtime: window.fixtureShells[3].runtime });
  });
  await codex.waitFor({ state: "detached" });
  assert.equal(await usage.getByRole("button").count(), 1);
  await page.evaluate(() => window.patchThread("t2", { runtime: window.fixtureShells[2].runtime }));
  await read(codex, "normal", 50);
  await page.evaluate(() => {
    const now = new Date().toISOString();
    window.patchThread("t2", { runtime: null, lastVisitedAt: now,
      latestRun: { runId: "r2", status: "completed", completedAt: now } });
  });
  await page.locator('[data-lane="review"] [data-kb-id="local:t2"]').waitFor();
  await page.locator('[data-lane="todo"] [data-kb-id="local:t1"]').waitFor();
  assert.equal(await usage.getByRole("button").count(), 2);
  const project = async name => {
    await page.locator(".kb-project").click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  await project("Atlas Studio");
  await codex.waitFor({ state: "detached" });
  await read(claude, "critical", 10);
  await project("All projects");
  await read(codex, "normal", 50);
  await page.evaluate(() => window.patchThread("t2", { settledOverride: "settled", settledAt: new Date().toISOString() }));
  await page.locator('[data-lane="done"] [data-kb-id="local:t2"]').waitFor();
  await codex.waitFor({ state: "detached" });
  await read(claude, "critical", 10);
  await page.evaluate(() => window.patchThread("t2", { settledOverride: "active", settledAt: null }));
  await read(codex, "normal", 50);
  await page.evaluate(() => { window.patchThread("t1", null); window.patchThread("t2", null); });
  await usage.waitFor({ state: "detached" });
  assert.deepEqual(await page.evaluate(() => window.commands), []);

  await scenario("draft");
  await page.evaluate(() => { for (const { id } of window.fixtureShells) window.patchThread(id, null); });
  await usage.waitFor({ state: "detached" });
  await page.evaluate(() => window.selectDraftModel(window.fixtureShells[0].modelSelection));
  await read(codex, "warning", 25);
  console.log("Active provider rings across To do, Working and Review, project scope, limits and thresholds passed.");
}

export async function headerFitTest(page) {
  for (const width of [360, 390, 520, 768]) {
    await page.setViewportSize({ width, height: 580 });
    const fits = await page.evaluate(() => {
      const usage = document.querySelector(".kb-usage");
      const exit = document.querySelector(".kb-exit-label").closest("button");
      return usage.scrollWidth <= usage.clientWidth && exit.getBoundingClientRect().right <= innerWidth
        && usage.getBoundingClientRect().left >= document.querySelector(".kb-root header h2 svg").getBoundingClientRect().right;
    });
    assert.ok(fits, "Provider rings and header controls should fit at " + width);
  }
  await page.setViewportSize({ width: 1440, height: 580 });
}
