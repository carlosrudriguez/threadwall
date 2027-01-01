/**
 * Check the two full-window layouts: opening conversations, returning, Escape, focus and turning Threadwall on or off.
 * Runs inside the browser suite against T3's real routes, sidebar, composer, dialogs and settings.
 */
import { join } from "node:path";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { themeFile } from "../scripts/build-themes.mjs";
import { boardFills, nextThreadKey, onwardKey, origin, paletteKey, shortcut, sidebarKey, threadFills } from "./build-harness.mjs";

/** Both controls stay between T3's sidebar toggle and the title, inside the area Electron does not drag. */
async function controlsClear(page, settled) {
  await settled();
  const at = await page.evaluate(() => {
    const box = node => node.getBoundingClientRect();
    const [back, next] = document.querySelectorAll(".kb-back button");
    const header = [...document.querySelectorAll("[data-chat-header], [data-right-panel-tabbar]")]
      .find(n => n.checkVisibility() && box(n).width > 0 && box(n).left < box(back).right);
    const toggle = [...document.querySelectorAll('[data-sidebar="trigger"]')].find(n => n.checkVisibility());
    return { toggle: box(toggle).right, start: box(back).left, middle: box(back).right, next: box(next).left,
      end: box(next).right, still: [".kb-back", ".kb-back-guard"].map(name => box(document.querySelector(name))).map(n => [n.left, n.right]),
      title: box(header).left + parseFloat(getComputedStyle(header).paddingLeft),
      cut: [...document.querySelectorAll(".kb-back button > span")].some(n => n.scrollWidth > n.clientWidth + 1) };
  });
  assert.ok(at.end + 4 <= at.title, "The next thread control covers the conversation title: " + JSON.stringify(at));
  assert.ok(at.start >= at.toggle, "Back to Threadwall covers the sidebar toggle");
  assert.ok(at.middle < at.next && !at.cut, "The controls do not fit: " + JSON.stringify(at));
  // Both boxes keep Electron from dragging the window, so they end where the controls do.
  assert.ok(at.still.every(([left, right]) => Math.abs(left - at.start) <= 1 && Math.abs(right - at.end) <= 1),
    "The window cannot be dragged beside the controls: " + JSON.stringify(at));
}

/** The notice of a filtered board sits between the title and T3's panel toggles, and leaves room for both. */
async function filtersClear(page) {
  const at = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const notice = box(".kb-narrowed");
    // T3 keeps its maximise button in place, but out of reach, until the right panel opens.
    const toggles = [...document.querySelectorAll("[data-workspace-titlebar-controls] button")]
      .filter(n => !n.closest(".kb-root, [inert], [aria-hidden='true']") && n.checkVisibility({ opacityProperty: true })).map(n => n.getBoundingClientRect().left);
    return { start: notice.left, end: notice.right, toggles: Math.min(...toggles), back: box(".kb-back button:last-of-type").right,
      title: document.querySelector("[data-chat-header] h2")?.getBoundingClientRect().right };
  });
  assert.ok(at.end <= at.toggles && at.start >= at.back && !(at.title > at.start + 1), "The filter notice does not fit: " + JSON.stringify(at));
}

/** The next thread in Review from a conversation, by click and by keys, in the cycle that N uses on the board. */
export async function onwardTest({ page, board, card, back, scenario, settled, capture }) {
  const next = page.locator(".kb-onward");
  const composer = page.getByTestId("composer-editor");
  const at = path => page.waitForFunction(expected => location.pathname === expected, path);
  const reads = (name, text) => page.waitForFunction(([label, shown]) => {
    const node = document.querySelector(".kb-onward");
    return node?.getAttribute("aria-label") === label && node.innerText.replace(/\s+/g, " ").trim() === shown;
  }, [name, text]).catch(async () => assert.fail(`Expected ${name}, got ` + await next.getAttribute("aria-label")));
  const stays = async path => {
    await page.keyboard.press(onwardKey);
    await page.waitForTimeout(150);
    assert.equal(new URL(page.url()).pathname, path);
  };
  const patch = (id, data) => page.evaluate(([key, input]) => window.patchThread(key, input), [id, data]);

  // From the composer, the keys type nothing and leave the message behind as a draft.
  await scenario("draft");
  // An earlier suite marked this one unread, which T3 remembers on the device across reloads.
  await patch("t7", { lastVisitedAt: new Date().toISOString() });
  await stays("/");
  await card("First draft").locator(".kb-open").click();
  await composer.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" kept");
  await reads("Next thread, 3 waiting", "Next · 3");
  await next.hover();
  await page.getByText(process.platform === "darwin" ? "3 waiting (⌥⌘J)" : "3 waiting (Ctrl+Alt+J)").waitFor();
  await composer.click();
  await page.keyboard.press(onwardKey);
  await at("/local/t4");
  await card("First draft kept").waitFor({ state: "attached" });
  assert.equal(await page.locator('[data-kb-id="draft:example"] .kb-title').textContent(), "First draft kept");

  // The open thread is neither counted nor offered, and the board carries on with the same cycle.
  await reads("Next thread, 2 waiting", "Next · 2");
  await next.click();
  await at("/local/t5");
  await back.click();
  await boardFills(page);
  await page.keyboard.press("n");
  await at("/local/t6");
  await page.keyboard.press(onwardKey);
  await at("/local/t4");

  // Whatever has focus or is open above the conversation keeps its keys.
  for (const html of ['<button data-terminal-owner="drawer">Terminal</button>', '<input aria-label="Rename">',
    '<div data-side-chat-pane><button>Side chat</button></div>', '<div role="dialog"><button>Dialog</button></div>']) {
    await page.locator(".kb-thread").evaluate((node, text) => {
      const probe = document.createElement("div");
      probe.id = "onward-probe";
      probe.innerHTML = text;
      node.append(probe);
      probe.querySelector("button,input").focus();
    }, html);
    await stays("/local/t4");
    await page.evaluate(() => document.querySelector("#onward-probe").remove());
  }
  await page.keyboard.press(paletteKey);
  await page.getByTestId("command-palette").waitFor();
  await stays("/local/t4");
  await page.keyboard.press("Escape");
  await page.getByTestId("command-palette").waitFor({ state: "detached" });

  // With nothing else waiting it stays in place, keeps focus and leads nowhere, until another agent asks.
  await next.focus();
  await patch("t5", { hasPendingUserInput: false });
  await patch("t6", { lastVisitedAt: new Date().toISOString() });
  await reads("No other thread waiting", "Next");
  assert.equal(await next.getAttribute("aria-disabled"), "true");
  assert.ok(await next.evaluate(node => node === document.activeElement));
  await page.keyboard.press("Enter");
  await stays("/local/t4");
  await patch("t2", { hasPendingApprovals: true });
  await reads("Next thread, 1 waiting", "Next · 1");

  // The queue is the board's, so a quick filter narrows it, and the control says so.
  await back.click();
  await boardFills(page);
  const questions = board.locator(".kb-filters button").filter({ hasText: "Questions" });
  await questions.click();
  await patch("t5", { hasPendingUserInput: true });
  await card("Select the launch date").locator(".kb-open").click();
  await reads("No other thread waiting on the filtered board", "Next");
  // T3's header names every filter, search included, and clears them in place. Offline, only a draft draws that header.
  await back.click();
  await board.getByRole("textbox", { name: "Search threads" }).fill("launch");
  await board.locator(".kb-start").click();
  await composer.waitFor();
  const notice = page.locator("[data-chat-header] .kb-narrowed");
  await notice.waitFor();
  assert.equal((await notice.innerText()).trim(), "Questions, “launch”");
  await reads("Next thread, 1 waiting on the filtered board", "Next · 1");
  const path = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Clear Threadwall filters: Questions, “launch”" }).click();
  await notice.waitFor({ state: "detached" });
  assert.ok(await next.evaluate(node => node === document.activeElement));
  await reads("Next thread, 3 waiting", "Next · 3");
  assert.equal(new URL(page.url()).pathname, path);

  // Only threads were opened. Turned off, Threadwall leaves neither the control nor its keys.
  assert.deepEqual(await page.evaluate(() => window.commands), []);
  await page.keyboard.press(shortcut);
  await next.waitFor({ state: "detached" });
  await stays(path);
  await page.keyboard.press(shortcut);
  await boardFills(page);

  // A long queue and a long search fit beside the title at every width, also in uppercase monospace.
  await scenario("large");
  await page.evaluate(() => { for (let i = 0; i < 110; i++) window.patchThread("v" + i, { hasPendingApprovals: true }); });
  await board.getByRole("textbox", { name: "Search threads" }).fill("the export now preserves the original time zone");
  await board.locator(".kb-start").click();
  await composer.waitFor();
  await page.waitForFunction(() => document.querySelector(".kb-onward")?.innerText.includes("99+"));
  const terminal = JSON.parse(readFileSync(themeFile("threadwall-terminal"), "utf8"));
  for (const theme of [null, terminal]) {
    assert.ok(await page.evaluate(file => window.applyTheme(file, "dark"), theme));
    for (const width of [390, 520, 768, 1023, 1024, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await settled();
      if (capture) await page.screenshot({ path: join(capture, `onward-${theme ? "terminal" : "stock"}-${width}.png`) });
      await controlsClear(page, settled);
      await filtersClear(page);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
  await page.evaluate(() => window.applyTheme(null, "light"));
  await page.setViewportSize({ width: 1440, height: 860 });
}

export async function panelTest({ page, board, card, lane, button, back, entry, scenario, settled, capture }) {
  const composer = page.getByTestId("composer-editor");
  const wrapper = page.locator('[data-slot="sidebar-wrapper"]');
  const palette = page.getByTestId("command-palette");
  // Fill the input, because typing can start before the opening palette takes focus.
  const ask = async text => {
    await page.keyboard.press(paletteKey);
    await palette.getByRole("combobox").fill(text);
  };
  const path = () => new URL(page.url()).pathname;
  const open = title => card(title).locator(".kb-open").click();
  const saved = () => page.evaluate(() => localStorage.getItem("threadwall.enabled.v1"));
  const returned = async () => {
    const view = await boardFills(page);
    assert.equal(path(), "/");
    return view;
  };
  const stays = async () => {
    await page.waitForTimeout(150);
    await threadFills(page);
  };
  const focused = id => page.waitForFunction(key =>
    document.activeElement?.matches(".kb-open") &&
    document.activeElement.closest("[data-kb-id]").dataset.kbId === key, id);
  const typing = () => page.waitForFunction(() => document.activeElement?.closest('[data-testid="composer-editor"]'));
  const snapshot = () => page.evaluate(() => ({
    left: document.querySelector(".kb-board").scrollLeft,
    lists: [...document.querySelectorAll(".kb-list")].map(n => n.scrollTop),
    columns: [...document.querySelectorAll(".kb-lane")].map(n => Math.round(n.getBoundingClientRect().width)),
    search: document.querySelector(".kb-search input").value,
    titles: [...document.querySelectorAll(".kb-title")].map(n => n.textContent),
  }));

  // Cards open T3's own conversation in place of the board, which keeps its search, scrolling and order.
  await scenario("many");
  const first = await boardFills(page);
  const search = board.getByRole("textbox", { name: "Search threads" });
  await search.fill("a");
  await page.waitForFunction(() => document.querySelectorAll('[data-lane="todo"] .kb-card').length > 0);
  await lane("review").locator(".kb-list").evaluate(n => { n.scrollTop = 700; });
  await page.evaluate(() => { window.boardNode = document.querySelector(".kb-root"); });
  const before = await snapshot();
  const target = lane("review").locator(".kb-card").nth(6);
  const id = await target.getAttribute("data-kb-id");
  await target.locator(".kb-open").click();
  await page.getByText("Thread unavailable").waitFor();
  assert.equal(path(), "/" + id.replace(":", "/"));
  await threadFills(page);
  await back.click();
  await returned();
  await focused(id);
  assert.deepEqual(await snapshot(), before);
  assert.ok(await page.evaluate(() => window.boardNode === document.querySelector(".kb-root")));

  // The board ignores T3's sidebar shortcut, and nothing here writes T3's saved sidebar state.
  await page.keyboard.press(sidebarKey);
  await page.waitForTimeout(150);
  assert.equal((await boardFills(page)).saved, first.saved);

  // An open menu keeps the toggle's shortcut, and each card's menu button lines up with its project name.
  const enabledBefore = await saved();
  await button("Board options").click();
  const viewMenu = page.locator('[data-slot="menu-popup"][data-open]');
  await viewMenu.waitFor();
  await page.keyboard.press(shortcut);
  await page.waitForTimeout(150);
  assert.equal(await saved(), enabledBefore);
  await page.keyboard.press("Escape");
  await viewMenu.waitFor({ state: "detached" });
  const offset = await target.evaluate(node => {
    const middle = selector => { const box = node.querySelector(selector).getBoundingClientRect(); return box.top + box.height / 2; };
    return middle(".kb-more") - middle(".kb-lead");
  });
  assert.ok(Math.abs(offset) <= 1, "The card menu is off centre by " + offset);

  // Settings opens over the board. Pages replace it with T3's own sidebar, and it comes back as it was.
  await ask("Open settings");
  await palette.getByText("Open settings", { exact: true }).first().click();
  const modal = page.locator("[data-app-modal]");
  await modal.waitFor();
  assert.ok(await board.isVisible());
  assert.equal(await page.locator(".kb-root[inert]").count(), 1);
  assert.equal(await page.locator("[data-app-sidebar]").isVisible(), false);
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached" });
  await page.evaluate(() => history.pushState(history.state, "", "/pull-requests"));
  await board.waitFor({ state: "hidden" });
  await page.locator("[data-app-sidebar]").waitFor();
  await page.evaluate(() => history.back());
  await returned();
  assert.deepEqual(await snapshot(), before);

  // History, explicit links and a fresh start each land where they should.
  await target.locator(".kb-open").click();
  await threadFills(page);
  await page.goBack();
  await returned();
  await page.goForward();
  await threadFills(page);
  await page.goto(origin + "/local/t4");
  await page.getByText("Thread unavailable").waitFor();
  assert.equal(path(), "/local/t4");
  await threadFills(page);
  await page.keyboard.press("Escape");
  await returned();
  await focused("local:t4");
  await page.goto(origin + "/");
  await returned();

  // T3's sidebar switches conversations as usual. The board then returns to the last one shown.
  await scenario("draft");
  // T3's thread shortcuts live in its sidebar, which stays mounted behind the board.
  await page.keyboard.press(nextThreadKey);
  await threadFills(page);
  await back.click();
  await returned();
  await open("Repair the export");
  await page.getByText("Thread unavailable").waitFor();
  await page.locator("[data-app-sidebar]").getByText("First draft").click();
  await composer.waitFor();
  assert.equal(path(), "/draft/example");
  await threadFills(page);
  await entry.click();
  await returned();
  await focused("draft:example");
  await page.mouse.move(700, 700);
  await page.waitForFunction(() => ![...document.querySelectorAll('[data-slot="tooltip-popup"]')].some(n => n.checkVisibility()));

  // Escape first belongs to whatever T3 has open.
  const order = () => lane("todo").locator(".kb-title").evaluateAll(nodes => nodes.map(n => n.textContent));
  const unopened = await order();
  assert.equal(unopened.at(-1), "First draft");
  await open("First draft");
  await typing();
  await page.waitForTimeout(300);
  assert.deepEqual(await order(), unopened, "Opening a draft moved its card");
  await page.keyboard.press("End");
  await page.keyboard.type(" with more detail");
  await card("First draft with more detail").waitFor({ state: "attached" });
  await page.keyboard.type(" /");
  const menu = page.locator('[data-composer-floating-layer], [data-chat-composer-menu], [role="listbox"]').first();
  await menu.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
  await stays();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press(paletteKey);
  await palette.waitFor();
  // The palette keeps the toggle's shortcut to itself, as it does for T3's own.
  await page.keyboard.press(shortcut);
  await page.keyboard.press("Escape");
  await palette.waitFor({ state: "detached" });
  await stays();
  // T3 stops a run from a listener that hears the key after the board's.
  await composer.click();
  await page.evaluate(() => addEventListener("keydown", event => event.preventDefault(), { once: true }));
  await page.keyboard.press("Escape");
  await stays();
  await page.evaluate(() => {
    const send = init => document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }));
    send({ isComposing: true });
    send({ repeat: true });
    send({ shiftKey: true });
  });
  await stays();
  for (const html of ['<button data-terminal-owner="drawer">Terminal</button>', '<input aria-label="Rename">',
    '<div data-side-chat-pane><button>Side chat</button></div>', '<div data-preview-panel-mode="inline"><button>Files</button></div>']) {
    await page.locator(".kb-thread").evaluate((node, text) => {
      const probe = document.createElement("div");
      probe.id = "escape-probe";
      probe.innerHTML = text;
      node.append(probe);
      probe.querySelector("button,input").focus();
    }, html);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(path(), "/draft/example", "Escape left " + html);
    await page.evaluate(() => document.querySelector("#escape-probe").remove());
  }
  await composer.click();
  await page.keyboard.press("Escape");
  await returned();
  await focused("draft:example");

  // The way back never covers T3's title, sidebar toggle or right panel, at any size.
  const clear = () => controlsClear(page, settled);
  await page.keyboard.press("Enter");
  await composer.waitFor();
  assert.match(await composer.innerText(), /First draft with more detail/);
  await clear();
  if (capture) await page.screenshot({ path: join(capture, "thread-1440.png") });
  const rightPanel = page.getByRole("button", { name: /Toggle (right|workspace) panel|right panel/i }).first();
  await rightPanel.click();
  await page.locator("[data-right-panel-tabbar]").waitFor();
  await clear();
  if (capture) await page.screenshot({ path: join(capture, "thread-right-panel.png") });
  await page.getByRole("button", { name: "Maximize panel" }).click();
  await page.locator('[data-chat-column-maximized-away="true"]').waitFor({ state: "attached" });
  await clear();
  await page.getByRole("button", { name: "Restore panel size" }).click();
  await page.locator('[data-chat-column-maximized-away="false"]').waitFor();
  // The open panel stays with its conversation and never shows on the board.
  await back.click();
  await returned();
  await open("First draft");
  await page.locator("[data-right-panel-tabbar]").waitFor();
  await rightPanel.click();

  // A sidebar the user collapsed stays collapsed around a visit to the board.
  await page.keyboard.press(sidebarKey);
  await page.locator('[data-sidebar-state="collapsed"]').waitFor();
  await clear();
  if (capture) await page.screenshot({ path: join(capture, "thread-collapsed.png") });
  await back.click();
  assert.equal((await returned()).saved, "false");
  await open("First draft");
  await composer.waitFor();
  assert.equal(await wrapper.getAttribute("data-sidebar-state"), "collapsed");
  await page.getByRole("button", { name: "Toggle main sidebar" }).click();
  await settled();
  assert.equal((await threadFills(page)).saved, "true");

  // The shortcut turns Threadwall off around the open conversation without reloading it, then on again.
  await composer.click();
  await page.evaluate(() => { window.composerNode = document.querySelector('[data-testid="composer-editor"]'); });
  await page.keyboard.press(shortcut);
  await threadFills(page, { threadwall: false });
  assert.equal(await saved(), "false");
  assert.equal(path(), "/draft/example");
  assert.equal(await board.count(), 0);
  assert.ok(await page.evaluate(() => window.composerNode === document.querySelector('[data-testid="composer-editor"]')));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  assert.equal(path(), "/draft/example");
  assert.equal(await entry.getAttribute("data-active"), "false");
  await page.keyboard.press(shortcut);
  await returned();
  assert.equal(await saved(), "true");

  // The sidebar entry names itself, turns Threadwall on and opens the board in one click.
  await button("Exit Threadwall").click();
  await page.locator("[data-app-sidebar]").waitFor();
  assert.equal(await saved(), "false");
  assert.equal(await board.count(), 0);
  assert.equal((await entry.innerText()).trim(), "Threadwall");
  const boardIcon = entry.locator("svg");
  assert.deepEqual(await boardIcon.evaluate(svg => {
    const { width, height } = svg.getBoundingClientRect();
    const { fill, stroke, color } = getComputedStyle(svg);
    const cards = [...svg.querySelectorAll("rect")].map(rect =>
      ["x", "y", "width", "height", "rx"].map(name => rect[name].baseVal.value));
    return { width, height, fill, followsTheme: stroke === color, cards };
  }), { width: 16, height: 16, fill: "none", followsTheme: true, cards: [
    [1.5, 2.5, 3, 5, 1], [1.5, 9.5, 3, 4, 1], [6.5, 2.5, 3, 11, 1], [11.5, 2.5, 3, 7, 1],
  ] });
  await entry.hover();
  const hint = process.platform === "darwin" ? "Threadwall (⌥⌘K)" : "Threadwall (Ctrl+Alt+K)";
  await page.getByText(hint).waitFor();
  const row = await entry.boundingBox();
  const { height } = page.viewportSize();
  assert.ok(row.y > height - 120 && row.y + row.height <= height, "Threadwall entry is not at the bottom of the sidebar");
  if (capture) await page.screenshot({ path: join(capture, "sidebar-off.png") });
  await entry.click();
  await returned();
  assert.equal(await saved(), "true");
  await open("First draft");
  await composer.waitFor();
  assert.equal(await entry.getAttribute("data-active"), "true");

  // T3's sidebar collapses to a toggle, so the entry's icon waits beside it, clear of the page's own title.
  const icon = page.locator(".kb-collapsed").getByRole("button", { name: "Threadwall", exact: true });
  await page.keyboard.press(sidebarKey);
  await page.locator('[data-sidebar-state="collapsed"]').waitFor();
  assert.equal(await icon.count(), 0, "The icon repeats Back to Threadwall");
  await page.keyboard.press(shortcut);
  await icon.waitFor();
  await settled();
  const [toggleBox, iconBox] = [await page.getByRole("button", { name: "Toggle main sidebar" }).boundingBox(), await icon.boundingBox()];
  const title = await page.locator("[data-chat-header]").evaluate(n => parseFloat(getComputedStyle(n).paddingLeft));
  assert.ok(iconBox.x >= toggleBox.x + toggleBox.width && iconBox.x + iconBox.width <= title, "The icon covers T3's header");
  await icon.hover();
  await page.getByText(hint).waitFor();
  if (capture) await page.screenshot({ path: join(capture, "collapsed-off.png") });
  await icon.click();
  assert.equal((await returned()).saved, "false");
  assert.equal(await saved(), "true");
  await open("First draft");
  await composer.waitFor();
  await page.getByRole("button", { name: "Toggle main sidebar" }).click();
  await threadFills(page);

  // The command palette offers both directions.
  const choose = async name => {
    await ask("threadwall");
    await palette.getByText(name, { exact: true }).click();
    await palette.waitFor({ state: "detached" });
  };
  await choose("Exit Threadwall");
  await threadFills(page, { threadwall: false });
  // A general word for such a board finds it too.
  await ask("kanban");
  await palette.getByText("Open Threadwall", { exact: true }).waitFor();
  assert.equal(await palette.getByText("Exit Threadwall", { exact: true }).count(), 0);
  await page.keyboard.press("Escape");
  await palette.waitFor({ state: "detached" });
  await choose("Open Threadwall");
  await returned();

  // Small windows keep the same two layouts, and T3's sidebar sheet never covers the board.
  await page.setViewportSize({ width: 390, height: 780 });
  await boardFills(page);
  await open("First draft");
  await composer.waitFor();
  await clear();
  assert.equal(await board.isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (capture) await page.screenshot({ path: join(capture, "thread-390.png") });
  const sheet = page.locator('[data-slot="sidebar"][data-mobile="true"]');
  await page.getByRole("button", { name: "Toggle main sidebar" }).first().click();
  await sheet.waitFor();
  await page.evaluate(() => history.back());
  await sheet.waitFor({ state: "hidden" });
  await returned();
  await open("First draft");
  await composer.waitFor();
  await page.getByRole("button", { name: "Toggle main sidebar" }).first().click();
  await entry.click();
  await sheet.waitFor({ state: "hidden" });
  await returned();

  // A small window has no room beside a card, so nothing may cover the next one.
  await card("Polish the date picker").scrollIntoViewIfNeeded();
  await card("Polish the date picker").hover();
  await page.waitForTimeout(900);
  assert.equal(await page.locator('[data-slot="tooltip-popup"][data-open]').count(), 0);
  await page.setViewportSize({ width: 1440, height: 860 });

  // Wrapped fills the window without T3's sidebar toggle, so the icon beside that goes too.
  await page.evaluate(() => history.pushState(history.state, "", "/pull-requests"));
  await page.locator("[data-app-sidebar]").waitFor();
  await page.keyboard.press(sidebarKey);
  await icon.waitFor();
  await page.evaluate(() => history.pushState(history.state, "", "/wrapped"));
  await icon.waitFor({ state: "detached" });
  await page.evaluate(() => history.back());
  await icon.waitFor();
  await page.keyboard.press(sidebarKey);
}
