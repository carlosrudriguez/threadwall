/**
 * Exercise the integrated frontend with synthetic records and no network or server.
 * Uses T3's Playwright dependency and an isolated headless Chromium profile.
 */
import { join } from "node:path";
import assert from "node:assert/strict";
import { boardFills, openApp, origin, shortcut, threadFills } from "./build-harness.mjs";
import { areasTest, badgeTest, mapSteadyTest, mapTest, mapThemeTest, mapTruthTest, routeToggleTest } from "./map.mjs";
import { outcomeTest, partsTest, settleTest } from "./offline.mjs";
import { onwardTest, panelTest } from "./panel.mjs";
import { boardControlsTest, ownThemesTest, themeTest } from "./production.mjs";

/** What a card or a sidebar row draws, in order: each text, icon and picture, without hover controls or board cues. */
function drawn(node) {
  const skip = ".kb-more, .kb-cues, .kb-detail, .kb-elapsed, .kb-progress, [data-testid^='sidebar-draft-indicator'], " +
    "[aria-label='Settle thread'], [aria-label^='Snooze'], [aria-label='Discard draft']";
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, item =>
    item.nodeType === Node.ELEMENT_NODE && item.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  const found = [];
  while (walker.nextNode()) {
    const item = walker.currentNode;
    if (item.nodeType === Node.TEXT_NODE) found.push(item.data);
    else if (item.localName === "svg") found.push([...item.children].map(part => part.outerHTML).join("").replace(/_r_\w+_/g, "")); // React's ids
  }
  return found.filter(Boolean);
}

/** Cards against T3's own rows: content, layout, hover card, menus, rename and what follows an action. */
async function cardTest({ page, board, card, lane, button, item, scenario, settled, capture }) {
  const shot = async name => { if (capture) { await settled(); await page.screenshot({ path: join(capture, name + ".png") }); } };
  const row = key => page.locator(`[data-app-sidebar] [data-sidebar-row="${key}"]`);
  // Retried, as T3 loads some project icons late and the minutes move on.
  const parity = async (tries = 20) => {
    const pairs = await page.evaluate(source => {
      const drawn = new Function("return " + source)();
      return [...document.querySelectorAll("[data-kb-id]")].map(({ dataset: { kbId: key } }) => {
        const [ours, theirs] = ["[data-kb-id", "[data-app-sidebar] [data-sidebar-row"].map(name => document.querySelector(`${name}="${CSS.escape(key)}"]`));
        return [key, drawn(ours), theirs ? drawn(theirs) : null];
      });
    }, drawn.toString());
    if (tries && pairs.some(([, ours, theirs]) => String(ours) !== String(theirs))) {
      await page.waitForTimeout(100);
      return parity(tries - 1);
    }
    for (const [key, ours, theirs] of pairs) assert.deepEqual(ours, theirs, key + " differs from its sidebar row");
    assert.ok(pairs.every(([, ours]) => ours.length >= 3));
    return pairs.length;
  };
  const popup = page.locator('[data-slot="tooltip-popup"][data-open]');
  const focused = id => page.waitForFunction(key => document.activeElement?.matches(".kb-open") &&
    document.activeElement.closest("[data-kb-id]").dataset.kbId === key, id);
  const menu = page.locator('[data-context-menu="true"]').first();
  const labels = async () => { await menu.waitFor(); return page.locator('[role="menuitem"]').allTextContents(); };
  const dismiss = async () => { await page.keyboard.press("Escape"); await menu.waitFor({ state: "detached" }); };
  const act = async (title, name) => { await card(title).click({ button: "right" }); await item(name).click(); };
  const place = async (title, action) => { await button("Organise " + title).click(); await item(action).click(); };
  const face = title => card(title).locator(".kb-open");

  // Icon, project, status or time, title, machine, badges and provider logo match the row in every layout.
  await scenario("draft");
  // Otherwise T3 folds running threads away, with no row to compare.
  await page.evaluate(() => window.updateClientSettings({ sidebarWorkingShelfEnabled: false }));
  await row("local:t2").waitFor({ state: "attached" });
  assert.equal(await parity(), 10);
  assert.match(await card("Plan the winter").innerText(), /🍊/u);
  assert.match(await card("Polish the date").locator(".kb-slot").innerText(), /^Working\s\d+m/);
  assert.match(await card("Repair the export").locator(".kb-slot").innerText(), /^\d+m$/);
  assert.equal(await card("Verify image sizes").getByRole("link", { name: /PR #42/ }).count(), 1);
  assert.equal(await page.locator(".kb-open *, .kb-card button button, .kb-card a button").count(), 0);
  const first = card("Repair the export").locator('[data-line="top"]');
  assert.match(await first.innerText(), /Atlas Studio/);
  await page.evaluate(() => window.updateClientSettings({ sidebarRowLayout: { top: ["title"], keep: [], hidden: ["terminals"],
    middle: ["projectIcon", "branch:wide", "spacer", "agents"], bottom: ["time", "spacer", "projectName", "environment:compact"] } }));
  await first.getByText("Repair the export").waitFor();
  assert.equal(await parity(), 10);
  assert.match(await card("Repair the export").locator('[data-line="middle"]').innerText(), /main/);
  await shot("card-layout");
  await page.evaluate(() => window.updateClientSettings({ sidebarRowLayout: {} }));
  await first.getByText("Atlas Studio").waitFor();

  // Cues only add what T3's label leaves out, and every shown word can be searched.
  const cues = async title => (await card(title).locator(".kb-cue").allInnerTexts()).join();
  assert.deepEqual([await cues("Plan the winter"), await cues("Publish the new"), await cues("Repair the export"),
    await cues("Verify image")], ["Not started", "", "Unsent reply", ""]);
  const search = board.getByRole("textbox", { name: "Search threads" });
  for (const [text, count] of [["atlas studio", 3], ["claude", 4], ["approval gallery", 1], ["main", 6], ["working", 2]]) {
    await search.fill(text);
    await page.waitForFunction(n => document.querySelectorAll(".kb-card").length === n, count);
  }
  await search.press("Escape");

  // T3's hover card opens beside the card in every column, and goes before anything else happens.
  await page.evaluate(at => window.patchThread("t8", { settledOverride: "settled", settledAt: at }), new Date().toISOString());
  for (const [title, side] of [["Plan the winter", "right"], ["Verify image sizes", "left"]]) {
    await card(title).hover({ position: { x: 60, y: 40 } });
    await popup.waitFor();
    assert.match(await popup.innerText(), new RegExp(title + "[^]*Studio Mac[^]*GPT-5.4"));
    assert.equal(await popup.getAttribute("data-side"), side);
    const box = await popup.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    if (side === "left") await shot("card-hover");
    await page.mouse.down();
    await popup.waitFor({ state: "detached" });
    await page.mouse.move(700, 820);
    await page.mouse.up();
  }
  await page.evaluate(() => window.patchThread("t8", { settledOverride: null, settledAt: null }));
  await card("First draft").hover();
  await page.waitForTimeout(900);
  assert.equal(await popup.count(), 0, "T3 shows no hover card for a draft");
  await page.keyboard.press("Tab");
  await face("Review the import").focus();
  await popup.waitFor();
  // Counts the hover cards that are not closing yet four frames after the board has gone.
  const late = page.evaluate(() => new Promise(done => (function look(frames) {
    if (frames === 4) done(document.querySelectorAll('[data-slot="tooltip-popup"][data-open]').length);
    else requestAnimationFrame(() => look(frames + !document.querySelector(".kb-root").checkVisibility()));
  })(0)));
  await page.keyboard.press("Enter");
  assert.equal(await late, 0, "A hover card outlived the board");
  await threadFills(page);
  await page.goBack();
  await boardFills(page);
  await focused("local:t6");
  await page.waitForTimeout(300);
  assert.equal(await popup.count(), 0, "Returning opened a hover card");

  // The menus are T3's own, also from the keyboard, and whatever its hidden sidebar has selected or filtered out.
  const theirs = async key => {
    await row(key).evaluate(n => n.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 })));
    const names = await labels();
    await dismiss();
    return names;
  };
  const expected = await theirs("local:t6");
  assert.ok(expected.includes("Rename…") && expected.includes("Settle") && expected.includes("Mark unread"));
  await card("Review the import").click({ button: "right" });
  assert.deepEqual(await labels(), expected);
  await shot("card-menu");
  await dismiss();
  const draftMenu = await row("draft:example").evaluate(n =>
    n.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }))).then(labels);
  await dismiss();
  await card("First draft").click({ button: "right" });
  assert.deepEqual(await labels(), draftMenu);
  assert.ok(draftMenu.includes("Discard draft"));
  await dismiss();
  for (const key of ["Shift+F10", "ContextMenu"]) {
    await face("Review the import").focus();
    await page.keyboard.press(key);
    assert.deepEqual(await labels(), expected);
    const [at, under] = [await menu.boundingBox(), await card("Review the import").boundingBox()];
    assert.ok(Math.abs(at.x - under.x) <= 8 && at.y > under.y && at.y <= under.y + under.height + 8, "The menu is not at the card");
    await dismiss();
    await focused("local:t6");
  }
  await page.evaluate(() => {
    window.selection.setState({ selectedThreadKeys: new Set(["local:t6", "local:t7"]) });
    window.uiState.getState().setSidebarProjectScopeKeys(["local:/work/p1"]);
  });
  await row("local:t6").waitFor({ state: "detached" });
  await card("Review the import").click({ button: "right" });
  assert.deepEqual(await labels(), expected);
  await dismiss();
  await page.evaluate(() => {
    window.selection.getState().clearSelection();
    window.uiState.getState().setSidebarProjectScopeKeys([]);
  });

  // Rename happens on the card and saves through T3. Nothing typed is lost, sent twice or taken for a shortcut.
  const field = page.getByRole("textbox", { name: "Thread title" });
  const commands = () => page.evaluate(() => window.commands.splice(0));
  await act("Review the import", "Rename…");
  await field.waitFor();
  assert.equal(await field.count(), 1);
  assert.equal(await board.locator(".kb-card input:focus").count(), 1);
  assert.equal(await card("All 238 entries").getAttribute("draggable"), "false");
  await page.keyboard.type("Imported entries");
  await page.evaluate(at => window.patchThread("t6", { lastVisitedAt: at, settledOverride: "settled", settledAt: at }), new Date().toISOString());
  await field.evaluate(n => n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, isComposing: true })));
  await page.waitForTimeout(150);
  assert.equal(await lane("review").getByRole("textbox").inputValue(), "Imported entries");
  await shot("card-rename");
  await page.keyboard.press("Enter");
  await lane("done").getByText("Imported entries").waitFor();
  assert.deepEqual((await commands()).map(command => command.title), ["Imported entries"]);
  await focused("local:t6");
  assert.equal(await popup.count(), 0);
  await page.keyboard.press("F2");
  await field.fill("Discarded");
  await page.keyboard.press("Escape");
  await field.waitFor({ state: "detached" });
  await focused("local:t6");
  await page.keyboard.press("F2");
  await field.fill("Saved by leaving");
  await card("All 238 entries").click({ position: { x: 60, y: 90 } });
  await card("Saved by leaving").waitFor();
  assert.deepEqual((await commands()).map(command => command.title), ["Saved by leaving"]);
  await boardFills(page);
  await page.evaluate(() => window.patchThread("t6", { lastVisitedAt: "2021-01-01T00:00:00Z", title: "Review the import", settledOverride: null, settledAt: null }));

  // Placement follows what the user did to the thread, and focus stays with the card or its neighbour.
  await place("Repair the export", "Move to To do");
  await lane("todo").getByText("Moved from Review").waitFor();
  await act("Repair the export", "Settle");
  await lane("done").getByText("Repair the export").waitFor();
  assert.equal(await cues("Repair the export"), "Unsent reply");
  await focused("local:t7");
  await button("Undo").or(board.locator(".kb-undo button")).first().click();
  await lane("todo").getByText("Moved from Review").waitFor();
  assert.equal(await page.evaluate(() => window.commands.splice(0).length), 2);
  await act("Repair the export", "Mark unread");
  await lane("review").getByText("Repair the export").waitFor();
  await act("Review the import", "Settle");
  await lane("done").getByText("Review the import").waitFor();
  await face("Publish the new").focus();
  await page.evaluate(() => window.patchThread("t4", null));
  await focused("local:t5");
  await act("First draft", "Discard draft");
  await card("First draft").waitFor({ state: "detached" });

  // Only cards near the window ask Git about their folder.
  await scenario("many");
  await page.waitForFunction(() => window.lookups.has("/work/tree-0"));
  await page.waitForTimeout(300);
  const asked = await page.evaluate(() => [...window.lookups].filter(name => name.startsWith("/work/tree-")).length);
  assert.ok(asked > 0 && asked < 15, asked + " cards asked Git at once");
}

export async function browserTest(root, capture) {
  const { browser, page, errors } = await openApp(root, join(root, "apps/web/dist-qa"));
  try {
    const board = page.locator(".kb-root");
    const button = name => board.getByRole("button", { name, exact: true });
    const item = name => page.getByRole("menuitem", { name, exact: true });
    const lane = name => page.locator('[data-lane="' + name + '"]');
    const card = name => page.locator(".kb-card").filter({ hasText: name });
    const back = page.getByRole("button", { name: "Back to Threadwall" });
    const overview = () => page.waitForFunction(() => [...document.querySelectorAll(".kb-lane")]
      .map(n => n.querySelectorAll(".kb-card").length).join() === "2,2,5,0");
    const settled = () => page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations === 1) a.finish();
    });
    await page.goto(origin + "/");
    await overview();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height, dark] of [[1440,860,false],[1060,740,true],[390,780,true]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(d => document.documentElement.classList.toggle("dark", d), dark);
      await settled();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll(".kb-card,.kb-tools,.kb-lane")].every(n => n.scrollWidth <= n.clientWidth + 1)));
      await boardFills(page);
      // Wide windows hold every control on one row. Narrower ones give the filters a second one.
      const rows = await page.evaluate(() => {
        const centre = n => { const { top, bottom } = n.getBoundingClientRect(); return Math.round((top + bottom) / 2); };
        return [...document.querySelectorAll(".kb-tools > *")].map(centre);
      });
      assert.equal(Math.max(...rows) - Math.min(...rows) <= 1, width >= 1248, width + " px: " + rows);
      assert.ok((await board.locator(".kb-project").boundingBox()).width >= 100, "The project button is squashed");
      if (capture) await page.screenshot({ path: join(capture, "board-" + width + ".png") });
    }
    await page.setViewportSize({ width: 1440, height: 760 });
    await page.evaluate(() => { window.patchThread("t2", { hasPendingApprovals: true }); });
    await button("Board options").click();
    await page.getByText("Compact cards").click();
    await page.keyboard.press("Escape");
    await lane("review").getByText("Polish the date picker").waitFor();
    await page.evaluate(() => { window.patchThread("t2", { hasPendingApprovals: false }); });
    await button("Board options").click();
    await page.getByText("Compact cards").click();
    await page.keyboard.press("Escape");
    await overview();
    // To do offers a new thread in the project where work last began, and the arrow offers the others.
    const other = button("New thread in another project");
    await lane("todo").locator(".kb-list > .kb-plan").waitFor();
    await button("New thread in Field notes").click();
    await page.waitForURL(origin + "/draft/*");
    assert.equal(await page.evaluate(() => window.createdProject), "p2");
    await back.click();
    await other.click();
    await item("Atlas Studio").click();
    await page.waitForURL(origin + "/draft/*");
    assert.equal(await page.evaluate(() => window.createdProject), "p1");
    await back.click();
    await overview();
    const search = board.getByRole("textbox", { name: "Search threads" });
    await search.fill("nothing like this");
    await lane("todo").locator(".kb-empty").getByText("No matches").waitFor();
    await lane("todo").locator(".kb-empty .kb-plan").waitFor();
    assert.equal(await board.locator(".kb-plan").count(), 1);
    await search.fill("winter");
    await card("Check invoice totals").waitFor({ state: "detached" });
    assert.equal(await page.locator(".kb-card").count(), 1);
    await search.press("Escape");
    await button("All projects").click();
    await item("Orchard").click();
    assert.equal(await page.locator(".kb-card").count(), 3);
    await button("New thread in Orchard").waitFor();
    assert.equal(await other.count(), 0);
    await button("New thread").click();
    await page.waitForURL(origin + "/draft/*");
    assert.equal(await page.evaluate(() => window.createdProject), "p0");
    await page.getByTestId("composer-editor").waitFor();
    await back.click();
    await button("Orchard").click();
    await item("All projects").click();
    await button("Sort threads, Recent first").click();
    await item("Title").click();
    assert.equal(await lane("todo").locator(".kb-title").first().textContent(), "Check invoice totals");
    await card("Plan the winter").dragTo(lane("review"));
    await lane("review").getByText("Plan the winter collection").waitFor();
    await page.reload();
    await lane("review").getByText("Plan the winter collection").waitFor();
    await button("Organise Plan the winter collection").click();
    await item("Restore to To do").click();
    await overview();
    await card("Publish the new gallery").dragTo(lane("done"));
    await overview();
    await button("Board options").click();
    await page.getByText("Working and review only", { exact: true }).click();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".kb-lane").count(), 2);
    await button("Working and review only").click();
    await overview();

    // The switch works in both directions, and turning it on needs nothing else to make the board home.
    const toggle = page.getByRole("switch", { name: "Threadwall" });
    const entry = page.locator("[data-app-sidebar]").getByRole("button", { name: "Threadwall", exact: true });
    const modal = page.locator("[data-app-modal]");
    await page.goto(origin + "/settings/threadwall");
    await toggle.click();
    await board.waitFor({ state: "detached" });
    await page.reload();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute("aria-checked"), "false");
    await page.goto(origin + "/");
    await page.getByRole("link", { name: "T3 Code home" }).waitFor();
    await entry.waitFor();
    assert.equal(await board.count(), 0);
    await page.goto(origin + "/settings/threadwall");
    await toggle.click();
    await board.waitFor();
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    await overview();
    assert.equal(new URL(page.url()).pathname, "/");
    await page.goto(origin + "/pull-requests");
    await page.getByRole("heading", { name: "Pull requests" }).or(page.getByText("Pull requests", { exact: true })).first().waitFor();
    await entry.click();
    await overview();
    await page.waitForFunction(() => document.activeElement?.closest(".kb-root"));
    await page.keyboard.press(shortcut);
    await board.waitFor({ state: "detached" });
    await page.keyboard.press(shortcut);
    await overview();
    await page.goto(origin + "/pull-requests");
    await page.locator("[data-app-sidebar]").getByRole("button", { name: "Back", exact: true }).click();
    await overview();

    const scenario = async name => {
      await page.evaluate(() => localStorage.removeItem("threadwall.view.v1"));
      await page.goto(origin + "/?" + name);
      await page.locator(".kb-card").first().waitFor();
    };
    const organise = async (title, action) => {
      await button("Organise " + title).press("Enter");
      await item(action).press("Enter");
    };
    await scenario("projects");
    await lane("running").getByText("Prepare the weekly digest").waitFor();
    await lane("review").getByText("Publish the new gallery").waitFor();
    await lane("review").getByText("Review the import").waitFor();
    await lane("review").getByText("Woke").waitFor();
    assert.equal(await card("Plan the winter").count(), 0);
    await button("New thread").click();
    await item("Orchard · /work/south").waitFor();
    assert.equal(await item("Atlas Studio").count(), 0);
    await item("Orchard · /work/north").click();
    await page.waitForURL(origin + "/draft/*");
    assert.equal(await page.evaluate(() => window.createdProject), "p0");
    await back.click();
    await button("All projects").click();
    await item("Orchard · /work/north").click();
    await card("Plan the winter").waitFor();
    assert.equal(await card("Polish the date picker").count(), 0);

    await scenario("many");
    await lane("review").getByRole("button", { name: /Show .* more/ }).click();
    await button("Organise Review the import").click();
    await item("Settle thread").waitFor();
    assert.equal(await page.getByRole("menuitem", { name: /Move to top/ }).count(), 0);
    await page.keyboard.press("Escape");
    await organise("Publish the new gallery", "Move to bottom of group");
    await page.waitForFunction(() => document.activeElement?.closest("[data-kb-id]")?.dataset.kbId === "local:t4");
    const moved = await card("Publish the new gallery").boundingBox();
    assert.ok(moved.y >= 0 && moved.y < 760);
    await page.goto(origin + "/?new");
    await lane("review").getByText("New decision").waitFor();
    assert.equal(await lane("review").locator(".kb-title").first().textContent(), "New decision");
    await organise("Plan the winter collection", "Settle thread");
    await page.waitForFunction(() => document.activeElement?.closest("[data-kb-id]")?.dataset.kbId === "local:t0");
    assert.equal(await lane("done").locator(".kb-open:focus").count(), 1);

    await scenario("draft");
    await card("Repair the export").getByText("Unsent reply").waitFor();
    await organise("First draft", "Move to Review");
    await lane("review").getByText("First draft").waitFor();
    await page.evaluate(() => window.editDraft("Edited draft"));
    await lane("todo").getByText("Edited draft").waitFor();
    const prefs = await page.evaluate(() => localStorage.getItem("threadwall.view.v1"));
    assert.equal(JSON.parse(prefs).placements["draft:example"], undefined);
    assert.doesNotMatch(prefs, /First draft|Edited draft|Private reply/);

    await boardControlsTest({ page, board, card, lane, button, back, scenario });
    await cardTest({ page, board, card, lane, button, item, scenario, settled, capture });
    await panelTest({ page, board, card, lane, button, back, entry, scenario, settled, capture });
    await onwardTest({ page, board, card, back, scenario, settled, capture });
    await outcomeTest({ page, card, lane, button, item, scenario });
    await settleTest({ page, card, lane, button, item, scenario, settled, capture });
    await partsTest({ page, board, card, lane, button, item, back, scenario, settled, capture });
    await badgeTest({ page, board, card, scenario, settled, capture });
    await routeToggleTest({ page, board, card, back, scenario, settled, capture });
    await mapTest({ page, board, card, back, scenario, settled, capture });
    await mapTruthTest({ page, board, card, scenario, settled, capture });
    await mapSteadyTest({ page, board, scenario, settled, capture });
    await areasTest({ page, board, card, back, scenario, settled, capture });
    await mapThemeTest({ page, scenario, settled, capture });
    await themeTest({ page, card, button, scenario });
    await ownThemesTest({ page, scenario });
    assert.deepEqual(errors, []);
    console.log("Browser checks passed for layout, filters, sorting, drag, home, conversations, focus and preferences.");
  } finally {
    await browser.close();
  }
}
