/**
 * Check what holds for any thread: that the release files work as built, and that T3's themes reach the board.
 * The release runs through T3's static client path with no accounts and one stored draft. Themes run in the browser
 * suite with its synthetic records.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { themeFile, themeIds } from "../scripts/build-themes.mjs";
import { boardFills, headerFitTest, onwardKey, openApp, origin, providerUsageTest, scrollbarTest, shortcut, sidebarKey, threadFills } from "./build-harness.mjs";

const draftKey = "t3code:composer-drafts:v1";
const storedDraft = {
  version: 9,
  state: {
    draftsByThreadKey: { example: { prompt: "Stored draft", attachments: [] } },
    draftThreadsByThreadKey: { example: {
      threadId: "stored-thread", environmentId: "local", projectId: "p0", logicalProjectKey: "local:p0",
      createdAt: "2026-12-01T09:00:00.000Z", runtimeMode: "full-access", interactionMode: "default",
      branch: null, worktreePath: null, envMode: "local", startFromOrigin: false, promotedTo: null,
    } },
    logicalProjectDraftThreadKeyByLogicalProjectKey: { "local:p0": "example" },
    stickyModelSelectionByProvider: {}, stickyOptionsByModelByProvider: {}, stickyActiveProvider: null,
  },
};

export async function productionTest(root, dist) {
  const { browser, page, errors } = await openApp(root, dist);
  try {
    const board = page.locator(".kb-root");
    const composer = page.getByTestId("composer-editor");
    const back = page.getByRole("button", { name: "Back to Threadwall" });
    const path = () => new URL(page.url()).pathname;
    const saved = () => page.evaluate(() => localStorage.getItem("threadwall.enabled.v1"));
    const same = () => page.evaluate(() => window.boardNode === document.querySelector(".kb-root"));
    const toggle = page.getByRole("switch", { name: "Threadwall" });
    const setting = async value => {
      await page.goto(origin + "/settings/threadwall");
      await page.getByText(/Threadwall is unofficial/).waitFor();
      await toggle.click();
      await page.waitForFunction(expected =>
        document.querySelector('[role="switch"][aria-label="Threadwall"]')?.getAttribute("aria-checked") === expected, value);
    };

    // A first start and a relaunch both open the board, without a shortcut or a redirect.
    await page.goto(origin + "/");
    await boardFills(page);
    assert.equal(await page.locator(".kb-lane").count(), 4);
    assert.ok(await board.getByRole("button", { name: "New thread", exact: true }).isDisabled());
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [draftKey, JSON.stringify(storedDraft)]);
    // Count every frame that shows the sidebar during a start, which must go straight to the board.
    await page.addInitScript(() => {
      window.sidebarFrames = 0;
      const look = () => {
        if (document.querySelector("[data-app-sidebar]")?.checkVisibility()) window.sidebarFrames++;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await boardFills(page);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.sidebarFrames), 0, "The sidebar flashed before the board");
    assert.equal(path(), "/");

    // T3's own sidebar stays hidden on the board, whatever its shortcut or saved state say.
    const sidebarState = () => page.evaluate(() => localStorage.getItem("chat_thread_sidebar_open"));
    const untouched = await sidebarState();
    await page.keyboard.press(sidebarKey);
    await page.waitForTimeout(150);
    await boardFills(page);
    assert.equal(await sidebarState(), untouched);

    // The macOS window buttons keep their space at the top left of the board.
    const start = await page.evaluate(() => {
      document.querySelector('[data-slot="sidebar-wrapper"]').style.setProperty("--workspace-controls-left", "90px");
      return document.querySelector(".kb-root > header h2").getBoundingClientRect().left;
    });
    assert.ok(start >= 90, "The board covers the window buttons");
    await page.reload();
    await board.waitFor();

    // Exit Threadwall returns to stock T3 at once. Its sidebar entry turns the board on and opens it in one click.
    const entry = page.locator("[data-app-sidebar]").getByRole("button", { name: "Threadwall", exact: true });
    const draft = page.locator("[data-app-sidebar]").getByText("Stored draft");
    const exit = board.getByRole("button", { name: "Exit Threadwall" });
    const [exitBox, { width }] = [await exit.boundingBox(), page.viewportSize()];
    assert.ok(exitBox.y < 52 && width - exitBox.x - exitBox.width <= 24, "Exit Threadwall is not at the top right");
    await exit.click();
    await draft.waitFor();
    assert.equal(await board.count(), 0);
    assert.equal(await saved(), "false");
    // The edits that lend the board T3's rows and menus leave T3's own sidebar working.
    await draft.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Discard draft" }).waitFor();
    await page.keyboard.press("Escape");
    await entry.click();
    await boardFills(page);
    assert.equal(await saved(), "true");

    // Conversations use T3's own layout. Back to Threadwall, Escape and the sidebar entry lead to the same board.
    await page.evaluate(() => { window.boardNode = document.querySelector(".kb-root"); });
    const openDraft = async () => {
      await page.evaluate(() => history.pushState(history.state, "", "/draft/example"));
      await composer.waitFor();
      await threadFills(page);
      assert.match(await composer.innerText(), /Stored draft/);
    };
    for (const leave of [() => back.click(), () => page.keyboard.press("Escape"), () => entry.click()]) {
      await openDraft();
      // Nothing waits in this profile, so the way to the next thread says so and its keys stay put.
      assert.equal(await page.getByRole("button", { name: "No other thread waiting" }).getAttribute("aria-disabled"), "true");
      await page.keyboard.press(onwardKey);
      await page.waitForTimeout(150);
      assert.equal(path(), "/draft/example");
      await leave();
      await boardFills(page);
      assert.equal(path(), "/");
      assert.ok(await same(), "The board was rebuilt");
      assert.equal(await saved(), "true");
    }

    // The shortcut turns Threadwall off and on from the board and from a conversation.
    await page.keyboard.press(shortcut);
    await board.waitFor({ state: "detached" });
    assert.equal(await saved(), "false");
    await page.keyboard.press(shortcut);
    await boardFills(page);
    await openDraft();
    await composer.click();
    await page.keyboard.press(shortcut);
    await threadFills(page, { threadwall: false });
    assert.equal(path(), "/draft/example");
    await page.reload();
    await composer.waitFor();
    await threadFills(page, { threadwall: false });
    await page.keyboard.press(shortcut);
    await boardFills(page);

    // Explicit links win over the home screen.
    await page.goto(origin + "/draft/example");
    await composer.waitFor();
    assert.equal(path(), "/draft/example");
    await page.goto(origin + "/local/missing");
    await page.getByText("Thread unavailable").waitFor();
    assert.equal(path(), "/local/missing");
    await threadFills(page);
    await page.goto(origin + "/");
    await board.waitFor();

    // Off restores T3's own start page and conversations. On makes the board home again.
    await setting("false");
    await page.goto(origin + "/");
    await page.getByRole("link", { name: "Threadwall home" }).waitFor();
    assert.equal(await board.count(), 0);
    await page.goto(origin + "/draft/example");
    await composer.waitFor();
    await threadFills(page, { threadwall: false });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(path(), "/draft/example");
    await setting("true");
    await page.goto(origin + "/");
    await boardFills(page);

    // A device that refuses the change says so, and Threadwall keeps its saved state.
    const refuse = () => page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === "threadwall.enabled.v1") throw new DOMException("Full", "QuotaExceededError");
        original.call(this, key, value);
      };
    });
    await refuse();
    for (const leave of [() => board.getByRole("button", { name: "Exit Threadwall" }).click(), () => page.keyboard.press(shortcut)]) {
      await leave();
      const notice = page.getByText("Could not exit Threadwall").last();
      await notice.waitFor();
      await boardFills(page);
      assert.equal(await saved(), "true");
    }
    await setting("false");
    await page.goto(origin + "/");
    await entry.waitFor();
    await refuse();
    await entry.click();
    await page.getByText("Could not turn on Threadwall").waitFor();
    assert.equal(await saved(), "false");
    assert.equal(await board.count(), 0);
    await setting("true");
    await refuse();
    await toggle.click();
    await page.getByRole("alert").filter({ hasText: "Could not save" }).waitFor();
    assert.equal(await toggle.getAttribute("aria-checked"), "true");

    // The built-in theme keeps its own name when the frontend is branded.
    await page.goto(origin + "/settings/appearance");
    const theme = page.getByRole("button", { name: "Use T3 Code theme", exact: true });
    await theme.waitFor();
    assert.equal(await theme.innerText(), "T3 Code");
    for (const name of ["Use T3 Code light mode", "Use T3 Code dark mode", "Duplicate T3 Code"]) {
      assert.ok(await page.getByRole("button", { name, exact: true }).isVisible(), name);
    }
    assert.deepEqual(errors, []);
    console.log("Production home, conversations, links, disabled state and Settings passed.");
  } finally {
    await browser.close();
  }
}

/** Square corners, type of its own and the plainest rule for each hook T3 themes use. Its values appear nowhere else. */
const probe = {
  version: 1, id: "probe", name: "Probe", appearance: "light", colors: { canvas: "#f4f1ea", text: "#201a14", border: "#b8a994" },
  variants: { dark: { canvas: "#10151a", text: "#e8eef2", border: "#3c4a55" } },
  css: `:root[data-theme-id] {
      --radius: 0px !important; --text-sm: 17px; --text-xs: 11px; --font-sans: "Probe", monospace;
      --warning-foreground: rgb(12 12 12) !important; --destructive-foreground: rgb(13 13 13) !important;
      & [data-chat-header] { background: rgb(2 2 2); }
    }
    [data-workspace-area="conversation"] { background: rgb(1 1 1); }
    [data-chat-header] h2 { letter-spacing: 2px; }
    [data-slot="settings-group"] { background: rgb(3 3 3); border-color: rgb(4 4 4); }
    [data-settings-scroll-target] > div > h2 { text-transform: uppercase; }
    [data-slot="input-group"] { background: rgb(5 5 5); }
    [data-slot="input"] { letter-spacing: 3px; }
    [data-slot="button"] { letter-spacing: 4px; }
    [data-sidebar-row] { --info-foreground: rgb(6 6 6); }
    [data-sidebar-row]:hover { background: rgb(7 7 7); box-shadow: none; color: rgb(8 8 8); }
    [data-sidebar-row]:focus-visible { outline: 5px dotted rgb(9 9 9); }
    [data-thread-item] { scroll-margin: 6px; }
    .kb-section { letter-spacing: 8px; }
    .kb-card[data-snoozed="true"] .kb-face { background: rgb(14 14 14); }
    ::-webkit-scrollbar-thumb { background-color: rgb(10 10 10); }
    :is([data-slot="menu-popup"], [data-slot="tooltip-popup"]) { outline: 7px solid rgb(11 11 11); }`,
};

/** What a theme does to T3's panels, rows, fields, header, conversation and type, it does to the board. */
export async function themeTest({ page, card, button, scenario }) {
  await providerUsageTest(page, scenario);
  await scenario("theme");
  await page.evaluate(() => window.patchThread("t5", { pendingUserInputAt: new Date(Date.now() - 20000).toISOString() }));
  await page.evaluate(() => window.patchThread("t0", { snoozedAt: new Date().toISOString(), snoozedUntil: new Date(Date.now() + 7200000).toISOString() }));
  const snoozed = '.kb-card[data-snoozed="true"] ';
  const looks = async expected => {
    for (const [selector, property, value, pseudo] of expected) {
      await page.waitForFunction(([target, name, wanted, part]) => {
        const node = document.querySelector(target);
        return node && getComputedStyle(node, part)[name] === wanted;
      }, [selector, property, value, pseudo])
        .catch(() => assert.fail(`The theme does not reach ${selector}: ${property} should be ${value}`));
    }
  };
  const rgb = n => `rgb(${n}, ${n}, ${n})`;
  const surfaces = () => page.evaluate(() => [".kb-lane", ".kb-face"].map(name => getComputedStyle(document.querySelector(name)).backgroundColor));
  const running = '[data-kb-id="local:t2"]';
  for (const mode of ["light", "dark"]) {
    assert.ok(await page.evaluate(([file, appearance]) => window.applyTheme(file, appearance), [probe, mode]));
    await page.mouse.move(1, 1);
    await looks([
      ...[".kb-lane", ".kb-face", ".kb-open", ".kb-empty, .kb-card"].map(name => [name, "borderTopLeftRadius", "0px"]),
      [".kb-backdrop", "backgroundColor", rgb(1)], [".kb-bar", "backgroundColor", rgb(2)],
      [".kb-root > header h2", "letterSpacing", "2px"],
      [".kb-lane", "backgroundColor", rgb(3)], [".kb-lane", "borderTopColor", rgb(4)], [".kb-lane h2", "textTransform", "uppercase"],
      [".kb-search", "backgroundColor", rgb(5)], [".kb-search input", "letterSpacing", "3px"],
      ...["header [data-slot=button]", ".kb-project", ".kb-more", ".kb-fold", ".kb-next", ".kb-filters button", ".kb-start"].map(name => [".kb-root " + name, "letterSpacing", "4px"]),
      ['.kb-ring [data-allowance="warning"]', "stroke", rgb(12)], ['.kb-ring [data-allowance="critical"]', "stroke", rgb(13)],
      ['[data-lane="running"] h2 svg', "color", rgb(6)], [running + ' .kb-slot [class*="text-info"]', "color", rgb(6)],
      [running, "scrollMarginTop", "6px"],
      ...["review", "todo"].map(name => [`[data-lane="${name}"] .kb-section`, "letterSpacing", "8px"]),
      [snoozed + ".kb-face", "backgroundColor", rgb(14)], [snoozed + ".kb-title", "fontFamily", "Probe, monospace"],
      [".kb-title", "fontSize", "17px"], [".kb-detail", "fontSize", "11px"], [".kb-elapsed", "fontSize", "11px"], [".kb-title", "fontFamily", "Probe, monospace"],
    ]);
    await page.setViewportSize({ width: 1440, height: 580 });
    await scrollbarTest(page, '[data-lane="review"] .kb-list', rgb(10));
    await page.setViewportSize({ width: 1440, height: 860 });
    const [laneColour, cardColour] = await surfaces();
    assert.notEqual(laneColour, cardColour, "Cards look like their lane");
    await card("Polish the date picker").hover({ position: { x: 90, y: 60 } });
    await looks([[running + " .kb-face", "backgroundColor", rgb(7)], [running + " .kb-face", "boxShadow", "none"],
      [running + " .kb-title", "color", rgb(8)], [running + " .kb-open", "backgroundColor", "rgba(0, 0, 0, 0)"],
      ['[data-slot="tooltip-popup"]', "outlineColor", rgb(11)]]);
    await page.keyboard.press("Tab");
    await card("Polish the date picker").locator(".kb-open").focus();
    await looks([[running + " .kb-open", "outlineWidth", "5px"], [running + " .kb-open", "outlineColor", rgb(9)]]);
    await button("Board options").click();
    await looks([['[data-slot="menu-popup"]', "outlineColor", rgb(11)]]);
    await page.keyboard.press("Escape");
  }
  // Only the look of a conversation is borrowed. Its place in T3's keyboard cycle is not.
  assert.equal(await page.locator('.kb-root [data-workspace-area="conversation"]:not([aria-hidden="true"])').count(), 0);
  await page.evaluate(() => window.applyTheme(null, "light"));
  await page.mouse.move(1, 1);
  await looks([[".kb-lane", "borderTopLeftRadius", "12px"], [".kb-face", "borderTopLeftRadius", "8px"], [".kb-title", "fontSize", "14px"]]);
}

/** Imports each finished theme through T3's own reader. Its scanlines stop at the board and continue on the cards. */
export async function ownThemesTest({ page, scenario }) {
  await scenario("theme");
  await page.mouse.move(1, 1);
  await page.setViewportSize({ width: 390, height: 580 });
  await scrollbarTest(page, ".kb-board");
  await page.setViewportSize({ width: 1440, height: 580 });
  for (const id of themeIds) {
    const file = JSON.parse(readFileSync(themeFile(id), "utf8"));
    for (const mode of ["light", "dark"]) {
      assert.ok(await page.evaluate(([theme, appearance]) => window.applyTheme(theme, appearance), [file, mode]));
      const { canvas } = mode === "dark" ? file : file.variants.light;
      await page.waitForFunction(([colour, dark]) => {
        const style = (selector, part) => getComputedStyle(document.querySelector(selector), part);
        const probe = document.createElement("i");
        probe.style.color = colour;
        document.body.append(probe);
        const wanted = getComputedStyle(probe).color;
        probe.remove();
        const board = document.querySelector(".kb-board").getBoundingClientRect();
        return document.documentElement.classList.contains("dark") === dark && style(".kb-backdrop").backgroundColor === wanted
          && Math.abs(innerHeight - parseFloat(style("body", "::after").bottom) - board.top) < 1
          && style(".kb-face", "::after").backgroundImage.includes("gradient");
      }, [canvas, mode === "dark"]).catch(() => assert.fail(id + " does not reach the board in " + mode));
      await headerFitTest(page);
      await scrollbarTest(page, '[data-lane="review"] .kb-list');
    }
  }
  await page.evaluate(() => window.applyTheme(null, "light"));
  await page.setViewportSize({ width: 1440, height: 860 });
}

/** Board controls use only the offline app's synthetic threads, including for route changes. */
export async function boardControlsTest({ page, board, card, lane, button, back, scenario }) {
  await scenario("draft");
  const press = key => page.keyboard.press(key);
  const quick = name => board.locator(".kb-filters button").filter({ hasText: name });
  const face = name => card(name).locator(".kb-open");
  const focus = selector => page.waitForFunction(s => document.activeElement.matches(s), selector);
  const patch = (id, data) => page.evaluate(([key, input]) => window.patchThread(key, input), [id, data]);
  for (const [name, title] of [["Approvals", "Publish the new gallery"], ["Questions", "Select the launch date"],
    ["Unread", "Review the import"], ["Unsent replies", "Repair the export"]]) {
    await quick(name).click();
    await card(title).waitFor();
    assert.equal(await board.locator(".kb-card").count(), 1);
    await quick(name).click();
  }
  await face("Polish the date").focus();
  await press("ArrowDown");
  await focus('[data-kb-id="local:t3"] .kb-open');
  await press("ArrowUp");
  await press("ArrowRight");
  await focus('[data-kb-id="local:t4"] .kb-open');
  await press("ArrowLeft");
  await focus('[data-kb-id="local:t2"] .kb-open');
  await face("Polish the date").dispatchEvent("keydown", { key: "/", code: "Digit7", shiftKey: true, bubbles: true });
  await focus(".kb-search input");
  await face("Polish the date").focus();
  await press("/");
  await focus(".kb-search input");
  await press("n");
  assert.equal(await board.locator(".kb-search input").inputValue(), "n");
  await press("Escape");
  await face("Polish the date").focus();
  await press("n");
  await back.waitFor();
  assert.equal(new URL(page.url()).pathname, "/local/t4");
  await back.click();
  await board.locator(".kb-next").click();
  await back.waitFor();
  assert.equal(new URL(page.url()).pathname, "/local/t5");
  await back.click();
  await button("Collapse Settled").click();
  await button("Collapse To do").click();
  await card("Repair the export").dragTo(lane("todo"));
  await page.waitForFunction(() => document.querySelector('[data-lane="todo"] .kb-count').textContent === "4");
  await button("Expand To do").click();
  await lane("todo").getByText("Repair the export").waitFor();
  await button("Collapse To do").click();
  await button("Board options").click();
  await page.getByText("Group by project", { exact: true }).click();
  await press("Escape");
  await page.reload();
  await button("Expand Settled").waitFor();
  await button("Expand To do").waitFor();
  assert.equal(await board.locator(".kb-list").count(), 2);
  assert.deepEqual(await lane("review").locator(".kb-group").allInnerTexts(), ["Atlas Studio", "Field notes", "Orchard", "Field notes"]);
  await button("Expand To do").click();
  await button("Expand Settled").click();
  const at = Date.now();
  const run = { runId: "r2", status: "failed", startedAt: new Date(at - 125000).toISOString(),
    completedAt: new Date(at).toISOString() };
  await patch("t4", { source: { pendingRuntimeRequest: { kind: "approval", createdAt: { epochMilliseconds: at - 65000 } } } });
  await card("Publish the new gallery").getByText(/Awaiting you 1m/).waitFor();
  await patch("t2", { source: { latestVisibleMessage: { role: "assistant", text: "Checking focus",
    updatedAt: { epochMilliseconds: at } } } });
  await card("Polish the date").getByText("Latest update · Checking focus").waitFor();
  const compact = async () => {
    await button("Board options").click();
    await page.getByText("Compact cards", { exact: true }).click();
    await press("Escape");
  };
  await compact();
  assert.equal(await card("Polish the date").locator(".kb-progress").isVisible(), false);
  await compact();
  await patch("t2", { pendingBackgroundTasks: [{ kind: "command", description: "Checking dates" }] });
  const active = card("Polish the date");
  await active.getByText("Background · Checking dates").waitFor();
  const tick = await card("Publish the new gallery").locator(".kb-elapsed").innerText();
  await page.waitForFunction(old => document.querySelector('[data-kb-id="local:t4"] .kb-elapsed').innerText !== old, tick);
  await patch("t2", { latestRun: { ...run, status: "interrupted" }, runtime: null, pendingBackgroundTasks: [] });
  await lane("review").getByText("Ran 2m 5s").waitFor();
  await patch("t2", { latestRun: run });
  await lane("review").getByText("Ran 2m 5s").waitFor();
  // A limited thread counts down to the reset T3 recorded for that stop, beside T3's own label.
  const clock = active.locator(".kb-elapsed");
  const limit = reset => patch("t2", { runtime: { status: "failed", activeRunId: null, providerInstanceId: "codex",
    lastErrorClass: "usage_limit", usageLimitResetAt: reset === null ? null : new Date(reset).toISOString() } });
  // Without a time of its own, or with one from before the stop, the ring's reset for this provider is no substitute.
  for (const reset of [null, at - 1000]) {
    await limit(at + 2520000);
    await clock.getByText(/^Resets in/).waitFor();
    await limit(reset);
    await clock.getByText(/^Reset/).waitFor({ state: "detached" });
    await active.locator(".kb-slot").getByText("Limited", { exact: true }).waitFor();
  }
  // A passed reset neither resumes the thread nor moves its card.
  await limit(Date.now() + 2000);
  await clock.getByText("Reset time passed", { exact: true }).waitFor();
  await lane("review").getByText("Limited", { exact: true }).waitFor();
  // T3 resumes it by itself only if its own plan for this stop says so, and waits for a longer snooze to end.
  const planned = new Date(at + 2520000).toISOString();
  await limit(at + 2520000);
  for (const [plan, text] of [[{ autoResume: true }, /^Resumes in 4[01]m \d+s$/], [{ autoResume: false }, /^Resets in 4[01]m/],
    [{ autoResume: true, runId: "earlier" }, /^Resets in 4[01]m/]]) {
    await patch("t2", { limitRecovery: { runId: "r2", resetAt: planned, ...plan } });
    await clock.getByText(text).waitFor();
  }
  await patch("t2", { limitRecovery: null });
  const reset = clock.getByText(/^Resets in 4[01]m \d+s$/);
  const left = await reset.innerText();
  await page.waitForFunction(old => !document.querySelector('[data-kb-id="local:t2"] .kb-elapsed').innerText.includes(old), left);
  assert.equal((await active.innerText()).match(/Limited/g).length, 1);
  // Read as ordinary text. Neither a live region nor the card's own label may repeat each tick.
  assert.equal(await reset.evaluate(node => !!node.closest("[aria-hidden='true'], [aria-live], [role='status'], [role='timer']")), false);
  assert.doesNotMatch(await active.locator(".kb-open").getAttribute("aria-label"), /Reset/);
  await compact();
  assert.equal(await reset.isVisible(), true);
  await compact();
  await quick("Failures").click();
  await active.waitFor();
  assert.equal(await board.locator(".kb-card").count(), 1);
  await patch("t2", { settledOverride: "settled", settledAt: new Date(at + 10000).toISOString() });
  await lane("done").getByText("Ran 2m 5s").waitFor();
  assert.equal(await clock.getByText(/^Reset/).count(), 0);
  assert.equal(await page.evaluate(() => window.commands.length), 0);
  await quick("Unsent replies").click();
  await button("Organise Repair the export").click();
  await page.getByRole("menuitem", { name: "Restore to Review", exact: true }).click();
  await board.locator('[role="status"]').filter({ hasText: "position 1 of 1" }).waitFor({ state: "attached" });
}
