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
  const harness = readFileSync(new URL("./harness.tsx", import.meta.url));
  writeFileSync(entry, harness, { flag: "wx" });
  try {
    const inject = (text, from, to) => {
      if (text.split(from).length !== 2) throw new Error("Fixture mismatch " + from);
      return text.replace(from, to);
    };
    writeFileSync(hook, inject(source, "void newThread.handleNewThread(ref)",
      "{ window.createdProject = ref.projectId; void newThread.handleNewThread(ref); }"));
    writeFileSync(page, inject(html, 'src="/src/bootstrap.ts"', 'src="/src/threadwall-harness.tsx"'));
    execFileSync("pnpm", ["exec", "vp", "build", "--outDir", "dist-qa"], { cwd, stdio: "inherit" });
  } finally {
    writeFileSync(hook, source);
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
