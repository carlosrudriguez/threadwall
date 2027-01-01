/**
 * Check where outcomes and settling put a card, and the parts of the board that Settings can turn off.
 * Runs inside the browser suite against T3's own handlers, with synthetic records in place of its server.
 */
import assert from "node:assert/strict";
import { join } from "node:path";

/** Cards follow what happened to a thread, also when T3 settles it by itself, refuses an action or loses it. */
export async function outcomeTest({ page, card, lane, button, item, scenario }) {
  const patch = (id, change) => page.evaluate(([key, value]) => window.patchThread(key, value), [id, change]);
  const act = async (title, name) => { await card(title).click({ button: "right" }); await item(name).click(); };
  const within = (name, title) => lane(name).locator(".kb-card").filter({ hasText: title }).waitFor();
  const ago = minutes => new Date(Date.now() - minutes * 60000 - 5000).toISOString();
  const never = "2021-01-01T00:00:00Z";
  await scenario("outcomes");

  // T3 dates its own settling to the last activity, so a result nobody has seen still asks for a look.
  const done = ago(30);
  // Once seen it is put away, even a plan, which would otherwise wait for a decision.
  for (const [status, hasActionableProposedPlan] of [["failed", false], ["completed", true], ["completed", false]]) {
    const thread = { settledOverride: "settled", settledAt: done, latestRun: { runId: "r8", status, completedAt: done },
      hasActionableProposedPlan, interactionMode: hasActionableProposedPlan ? "plan" : "default" };
    await patch("t8", { ...thread, lastVisitedAt: never });
    await within("review", "Verify image sizes");
    await patch("t8", { ...thread, lastVisitedAt: ago(1) });
    await within("done", "Verify image sizes");
  }

  // A settled card shows when it was settled, as its sidebar row does, and stays put away even if unread.
  await patch("t8", { settledAt: ago(4) });
  await card("Verify image sizes").locator(".kb-slot").getByText(/^[34]m$/).waitFor();
  await patch("t8", { lastVisitedAt: never });
  await card("Verify image sizes").locator(".kb-slot").getByText("Done", { exact: true }).waitFor();
  await within("done", "Verify image sizes");
  // Marking it unread brings it back until it is read.
  await patch("t8", { lastVisitedAt: ago(1) });
  await act("Verify image sizes", "Mark unread");
  await within("review", "Verify image sizes");
  await card("Verify image sizes").getByText("Settled").waitFor();
  await patch("t8", { lastVisitedAt: ago(0) });
  await within("done", "Verify image sizes");

  // A refused action changes nothing, not even once the thread becomes unread some other way.
  await patch("t6", { lastVisitedAt: ago(0) });
  await button("Organise Review the import").click();
  await item("Move to To do").click();
  await within("todo", "Review the import");
  await page.evaluate(() => { window.refuse = true; });
  await act("Review the import", "Mark unread");
  await page.getByText("Could not mark thread unread").waitFor();
  await patch("t6", { lastVisitedAt: never });
  await page.waitForTimeout(150);
  await within("todo", "Review the import");
  await page.evaluate(() => { window.refuse = false; });
  await patch("t6", { lastVisitedAt: ago(0) });
  await act("Review the import", "Mark unread");
  await within("review", "Review the import");

  // A card can go while its menu is open. Renaming it then must not hold the others still.
  await card("Select the launch date").click({ button: "right" });
  await item("Rename…").waitFor();
  await patch("t5", null);
  await card("Select the launch date").waitFor({ state: "detached" });
  await item("Rename…").click();
  await patch("t0", { hasPendingApprovals: true });
  await within("review", "Plan the winter collection");
}

/** Settled holds what T3 has settled and nothing else. Moves in and out are T3's own, and only its answer keeps them. */
export async function settleTest({ page, card, lane, button, item, scenario, settled, capture }) {
  const patch = (id, change) => page.evaluate(([key, value]) => window.patchThread(key, value), [id, change]);
  const within = (name, title) => lane(name).locator(".kb-card").filter({ hasText: title }).waitFor();
  // Each move hands focus to a card, and the next key press must not overtake that.
  const focused = () => page.waitForFunction(() => document.activeElement?.matches(".kb-open"));
  const organise = async (title, action) => {
    await button("Organise " + title).press("Enter");
    await item(action).press("Enter");
    await focused();
  };
  const undo = () => page.locator(".kb-undo button").first().click();
  const sent = () => page.evaluate(() => window.commands.splice(0).map(({ threadId, reason }) => threadId + (reason ? " out" : "")));
  const saved = () => page.evaluate(() => localStorage.getItem("threadwall.view.v1"));
  const spoken = () => page.locator('.kb-root > [role="status"]').first().textContent();
  const says = text => page.waitForFunction(wanted => document.querySelector('.kb-root > [role="status"]').textContent.includes(wanted), text);
  const order = name => lane(name).locator(".kb-title").allInnerTexts();
  const answer = refuse => page.evaluate(no => { window.refuse = no; window.hold = new Promise(done => { window.release = done; }); }, refuse);
  const release = () => page.evaluate(() => { window.release(); window.hold = undefined; });
  const moves = async title => {
    // A card that can neither move nor change its order has no menu.
    if (!await button("Organise " + title).count()) return [];
    await button("Organise " + title).press("Enter");
    await page.getByRole("menuitem").first().waitFor();
    const names = await page.getByRole("menuitem").allInnerTexts();
    await page.keyboard.press("Escape");
    await page.getByRole("menuitem").first().waitFor({ state: "detached" });
    return names.filter(name => !/^Move to (top|bottom)/.test(name));
  };
  /** Holds a card over a column, and says whether the column would take it. */
  const holdOver = async (title, name) => {
    await card(title).hover({ position: { x: 60, y: 40 } });
    await page.mouse.down();
    const box = await lane(name).boundingBox();
    await page.mouse.move(box.x + 60, box.y + 200, { steps: 6 });
    await page.waitForFunction(() => document.querySelector('.kb-card[data-dragging="true"]'));
    await page.mouse.move(box.x + 90, box.y + 210, { steps: 3 });
    const over = await page.waitForFunction(key => ["target", "blocked"].find(state =>
      document.querySelector(`[data-lane="${key}"]`).dataset[state] === "true"), name);
    return over.jsonValue();
  };
  const drag = async (title, name) => { await holdOver(title, name); await page.mouse.up(); await focused(); };
  const [exported, images, imported] = ["Repair the export", "Verify image sizes", "Review the import"];
  const now = () => new Date().toISOString();

  // Finished threads stay in Review, read, stopped or failed: requests first, then unread ones.
  await scenario("settling");
  assert.deepEqual((await order("review")).slice(2), [imported, exported, images]);
  const run = { runId: "r8", status: "interrupted", completedAt: now() };
  await patch("t8", { latestRun: run, lastVisitedAt: now() });
  await lane("review").getByText("Stopped").waitFor();
  await patch("t8", { latestRun: { ...run, status: "failed" }, lastVisitedAt: now() });
  await lane("review").locator('[data-kb-id="local:t8"][data-priority="normal"]').waitFor();
  assert.deepEqual(await order("done"), []);

  // An agent settles and un-settles through T3's server, which the board only sees in the record.
  await patch("t8", { settledOverride: "settled", settledAt: now(), updatedAt: now() });
  await within("done", images);
  await patch("t8", { settledOverride: "active", settledAt: null, updatedAt: now() });
  await within("review", images);
  assert.deepEqual(await sent(), []);

  // The menu settles this thread alone, whatever T3's hidden sidebar has selected, and says so once T3 agrees.
  await page.evaluate(() => window.selection.setState({ selectedThreadKeys: new Set(["local:t7", "local:t8"]) }));
  await answer(false);
  await organise(exported, "Settle thread");
  await within("done", exported);
  assert.doesNotMatch(await spoken(), /Settled/);
  await release();
  await says("Repair the export moved to Settled, position 1 of 1");
  assert.deepEqual(await sent(), ["t7"]);
  await button("Sort threads, Recent first").waitFor();
  assert.doesNotMatch(await card(exported).innerText(), /Settled|Moved/);
  await page.evaluate(() => window.selection.getState().clearSelection());
  await undo();
  await within("review", exported);

  // Undo knows the column a card was in, and a drop settles as the menu does.
  await organise(exported, "Move to To do");
  await sent();
  assert.equal(await holdOver(exported, "done"), "target");
  await lane("done").getByText("Settle thread", { exact: true }).waitFor();
  if (capture) { await settled(); await page.screenshot({ path: join(capture, "settle-drag.png") }); }
  await page.mouse.up();
  await within("done", exported);
  await undo();
  await within("todo", exported);
  assert.deepEqual(await sent(), ["t7", "t7 out"]);

  // Leaving Settled un-settles, and the card stays where it was put once T3's server has answered.
  await organise(images, "Settle thread");
  await within("done", images);
  await answer(false);
  await drag(images, "todo");
  await within("todo", images);
  await release();
  await says("Verify image sizes moved to To do");
  await page.waitForTimeout(150);
  await within("todo", images);
  await organise(images, "Settle thread");
  await within("done", images);
  await organise(images, "Un-settle and move to Review");
  await says("Verify image sizes moved to Review");
  assert.deepEqual(await sent(), ["t8", "t8 out", "t8", "t8 out"]);

  // A refusal puts the card back and leaves nothing behind, whichever way it was going.
  for (const [from, to, title, notice] of [["todo", "done", exported, "Failed to settle thread"], ["done", "todo", images, "Failed to un-settle thread"]]) {
    if (from === "done") { await organise(title, "Settle thread"); await says(title + " moved to Settled"); }
    const [before, said] = [await saved(), await spoken()];
    await answer(true);
    await drag(title, to);
    await within(to, title);
    await release();
    await within(from, title);
    await page.getByText(notice).first().waitFor();
    await page.waitForTimeout(150);
    await within(from, title);
    assert.deepEqual([await saved(), await spoken()], [before, said]);
    await page.evaluate(() => { window.refuse = false; });
  }
  await sent();

  // Placing on the board is not settling: a new order and a reset send nothing.
  await organise(imported, "Settle thread");
  await within("done", imported);
  await sent();
  const [first, second] = await order("done");
  await organise(first, "Move to bottom");
  await page.waitForFunction(title => document.querySelector('[data-lane="done"] .kb-title').textContent === title, second);
  await button("Board options").click();
  await item("Restore automatic placement").click();
  await within("review", exported);
  assert.deepEqual(await order("done"), [first, second]);
  assert.deepEqual(await sent(), []);

  // What T3 would refuse is not on offer: work, open requests, drafts and connections that may only look.
  for (const title of ["Publish the new gallery", "Polish the date picker"]) {
    assert.equal(await holdOver(title, "done"), "blocked");
    await page.mouse.up();
  }
  const set = async (name, value) => {
    await page.evaluate(([setter, on]) => window[setter](on), [name, value]);
    await page.waitForTimeout(150);
  };
  await set("setReadOnly", true);
  assert.deepEqual([await moves(exported), await moves(first)], [["Move to To do"], []]);
  assert.equal(await holdOver(exported, "done"), "blocked");
  await page.mouse.up();
  await set("setReadOnly", false);
  await set("setConnected", false);
  assert.deepEqual([await moves(exported), await moves(first)], [["Move to To do"], []]);
  await set("setConnected", true);
  assert.deepEqual([await moves(exported), await moves(first)], [["Move to To do", "Settle thread"], ["Un-settle and move to To do", "Un-settle and move to Review"]]);
  // A result T3 settled by itself waits in Review until it is seen, and only there.
  const at = now();
  await patch("t7", { settledOverride: "settled", settledAt: at, latestRun: { runId: "r7b", status: "completed", completedAt: at }, lastVisitedAt: "2021-01-01T00:00:00Z" });
  await page.waitForTimeout(150);
  assert.deepEqual(await moves(exported), []);
  assert.deepEqual(await sent(), []);

  // A move on its way gives in to T3's record: to the next move, which T3 ignores if it repeats one it is still
  // working on, to T3's own menu, and to a thread that goes away.
  await scenario("settling");
  await answer(false);
  await organise(exported, "Settle thread");
  await organise(exported, "Un-settle and move to To do");
  await within("todo", exported);
  await organise(exported, "Settle thread");
  await within("todo", exported);
  await release();
  await says("Repair the export moved to To do");
  await page.waitForTimeout(150);
  await within("todo", exported);
  assert.deepEqual(await sent(), ["t7", "t7 out"]);
  await answer(false);
  await organise(images, "Settle thread");
  await card(images).click({ button: "right" });
  await item("Un-settle").click();
  await within("review", images);
  await organise(imported, "Settle thread");
  await patch("t6", null);
  await card(imported).waitFor({ state: "detached" });
  await release();
  await page.waitForTimeout(150);
  await within("review", images);
  assert.doesNotMatch(await spoken(), /Verify|Review the import/);
  assert.deepEqual(await sent(), ["t8", "t8 out", "t6"]);

  // Work that starts before T3 has settled the thread is never hidden, whatever T3 answers.
  await scenario("settling");
  await answer(true);
  await drag(exported, "done");
  await within("done", exported);
  const working = { runId: "r9", status: "running", startedAt: now(), completedAt: null };
  await patch("t7", { settledOverride: null, settledAt: null, latestRun: working, runtime: { status: "running", activeRunId: "r9", providerInstanceId: "codex" } });
  await within("running", exported);
  await release();
  await page.getByText("Failed to settle thread").first().waitFor();
  await within("running", exported);
  await page.evaluate(() => { window.refuse = false; });

  // Of several moves before an answer the last one counts, on the board, in what is saved and after a refusal.
  await drag(images, "done");
  await says("Verify image sizes moved to Settled");
  await drag(imported, "done");
  await says("Review the import moved to Settled, position 1 of 2");
  await button("Sort threads, Recent first").waitFor();
  for (const refuse of [true, false]) {
    const before = await saved();
    await answer(refuse);
    await organise(images, "Un-settle and move to To do");
    await within("todo", images);
    await organise(images, "Restore to Review");
    await within("review", images);
    await page.waitForTimeout(150);
    await within("review", images);
    assert.equal(await saved(), before);
    await release();
    if (!refuse) await says("Verify image sizes moved to Review");
    await within(refuse ? "done" : "review", images);
    await page.waitForTimeout(150);
    await within(refuse ? "done" : "review", images);
    assert.equal(JSON.parse(await saved())?.placements["local:t8"], undefined);
  }
  await organise(images, "Settle thread");
  await says("Verify image sizes moved to Settled");
  await answer(false);
  await organise(images, "Un-settle and move to To do");
  await organise(images, "Settle thread");
  await within("done", images);
  await release();
  await page.waitForTimeout(150);
  await undo();
  await within("todo", images);
  await organise(images, "Settle thread");
  await within("done", images);
  await answer(false);
  await organise(images, "Un-settle and move to To do");
  await page.evaluate(() => { window.hold = undefined; });
  await card(images).click({ button: "right" });
  await item("Mark unread").click();
  await page.waitForFunction(() => window.commands.at(-1).threadId === "t8" && !window.commands.at(-1).reason);
  await page.waitForTimeout(150);
  await release();
  await says("Verify image sizes moved to To do");
  await within("review", images);
  await page.waitForTimeout(150);
  await within("review", images);

  // A drag ends wherever its card has gone meanwhile, and only a card can be dropped.
  const dropLink = name => lane(name).evaluate(node => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/uri-list", "https://example.com");
    return ["dragover", "drop"].map(type =>
      node.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer })));
  });
  const idle = () => page.waitForFunction(() => !document.querySelector('[data-dragging="true"], [data-blocked="true"]'));
  await scenario("settling");
  await holdOver(exported, "done");
  assert.deepEqual(await dropLink("done"), [true, true]);
  await patch("t7", { settledOverride: "settled", settledAt: now() });
  await within("done", exported);
  await page.keyboard.press("Escape");
  await idle();
  await page.mouse.up();
  await dropLink("todo");
  await holdOver(images, "done");
  await patch("t8", { archivedAt: now() });
  await card(images).waitFor({ state: "detached" });
  await page.mouse.move(700, 20);
  await page.mouse.up();
  await patch("t8", { archivedAt: null });
  await within("review", images);
  await idle();
  assert.deepEqual(await sent(), []);

  // The filter for running work and reviews stays on, and focus goes to the next card.
  await scenario("settling");
  await button("Board options").click();
  await page.getByText("Working and review only", { exact: true }).click();
  await page.keyboard.press("Escape");
  await organise(imported, "Settle thread");
  await card(imported).waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement?.closest("[data-kb-id]")?.dataset.kbId === "local:t7");
  assert.equal(await page.locator(".kb-lane").count(), 2);

  // Hundreds of finished threads stay quick: one page of cards, and one card moves at a time.
  await scenario("large");
  assert.equal(await lane("review").locator("h2 .kb-count").textContent(), "255");
  assert.equal(await lane("review").locator(".kb-card").count(), 50);
  await lane("review").getByRole("button", { name: "Show 50 more" }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-lane="review"] .kb-card').length === 100);
  const spent = await page.evaluate(async () => {
    const start = performance.now();
    window.patchThread("v3", { settledOverride: "settled", settledAt: new Date().toISOString() });
    while (!document.querySelector('[data-lane="done"] [data-kb-id="local:v3"]')) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  assert.ok(spent < 1000, "Settling one of 260 threads took " + Math.round(spent) + " ms");
  // T3 can also answer before the board has drawn its new record, and the chosen column still counts.
  await page.evaluate(() => {
    window.path = [];
    new MutationObserver(() => {
      const at = document.querySelector('[data-kb-id="local:v3"]')?.closest("[data-lane]")?.dataset.lane;
      if (at !== (window.path.at(-1) ?? "done")) window.path.push(at);
    }).observe(document.querySelector(".kb-board"), { childList: true, subtree: true });
  });
  await organise("Result 3", "Un-settle and move to To do");
  await says("Result 3 moved to To do");
  await page.waitForTimeout(150);
  assert.deepEqual(await page.evaluate(() => window.path), ["todo"]);
  console.log("Settling one of 260 threads shows after " + Math.round(spent) + " ms.");
}

/** Sections in Review, snoozed threads below To do, and the switches that turn these and the provider rings off. */
export async function partsTest({ page, board, card, lane, button, item, back, scenario, settled, capture }) {
  const patch = (id, change) => page.evaluate(([key, value]) => window.patchThread(key, value), [id, change]);
  const shot = async name => { if (capture) { await settled(); await page.screenshot({ path: join(capture, name + ".png") }); } };
  const ahead = minutes => new Date(Date.now() + minutes * 60000).toISOString();
  const now = () => new Date().toISOString();
  /** Headings and titles of a column, in the order they are drawn. T3 may have kept drafts from earlier suites. */
  const reads = (name, expected) => page.waitForFunction(([key, wanted]) =>
    [...document.querySelectorAll(`[data-lane="${key}"] :is(.kb-section, .kb-title)`)].filter(n => !n.closest("[data-kb-id^='draft:']")).map(n => n.innerText.replace(/\s+/g, " ").trim()).join("|") === wanted,
  [name, expected.join("|")]).catch(async () => assert.fail(name + " shows " + JSON.stringify(
    await lane(name).locator(".kb-section, .kb-title").allInnerTexts()) + ", not " + JSON.stringify(expected)));
  const saved = key => page.evaluate(name => JSON.parse(localStorage.getItem("threadwall.view.v1"))?.[name], key);
  const count = name => lane(name).locator("h2 .kb-count").first().textContent();
  const search = board.getByRole("textbox", { name: "Search threads" });
  const [gallery, launch, imported, exported, images] =
    ["Publish the new gallery", "Select the launch date", "Review the import", "Repair the export", "Verify image sizes"];

  // Requests, then news, then what has been seen. Only Seen folds, which is remembered.
  await scenario("parts");
  // Earlier suites marked one of these unread, which T3 remembers on the device across reloads.
  const read = async () => { for (const id of ["t7", "t8"]) await patch(id, { lastVisitedAt: now() }); };
  await read();
  // Folded, the heading also says how many cards are out of sight.
  const tucked = n => `Seen ${n} ${n} hidden`;
  const top = ["Needs you 2", gallery, launch, "New 1", imported];
  await reads("review", [...top, "Seen 2", exported, images]);
  assert.equal(await lane("review").locator(".kb-section button").count(), 1);
  await shot("parts-open");
  const seen = lane("review").getByRole("button", { name: "Seen 2" });
  await seen.click();
  await reads("review", [...top, tucked(2)]);
  assert.equal(await seen.getAttribute("aria-expanded"), "false");
  assert.equal(await count("review"), "5");
  await page.reload();
  await card(gallery).waitFor();
  await read();
  await reads("review", [...top, tucked(2)]);

  // A search and a quick filter open it until they are cleared.
  await search.fill("repair");
  await reads("review", ["Seen 1", exported]);
  assert.equal(await lane("review").locator(".kb-section button").count(), 0);
  await search.press("Escape");
  await reads("review", [...top, tucked(2)]);

  // A thread read while it is folded joins it out of sight, and focus stays on the board.
  await card(imported).locator(".kb-open").click();
  await patch("t6", { lastVisitedAt: now() });
  await back.click();
  await reads("review", [...top.slice(0, 3), tucked(3)]);
  await page.waitForFunction(() => document.activeElement?.closest(".kb-root"));

  // Folding keeps the very button that has focus, so a second press opens the section again.
  await lane("review").getByRole("button", { name: "Seen 3" }).focus();
  await page.evaluate(() => { window.heading = document.activeElement; });
  for (const open of ["true", "false"]) {
    await page.keyboard.press("Enter");
    await page.waitForFunction(expected => window.heading.isConnected && window.heading === document.activeElement &&
      window.heading.getAttribute("aria-expanded") === expected, open);
  }
  assert.equal(await card(imported).count(), 0, "Folding leaves the last opened thread in sight");

  // A card keeps to its section. Dropped into a folded Seen it joins that, and the heading says so first.
  const fold = count => lane("review").getByRole("button", { name: "Seen " + count }).click();
  await fold(3);
  await button("Organise " + exported).click();
  await item("Move to To do").click();
  await lane("todo").getByText(exported).waitFor();
  await fold(2);
  await card(exported).hover({ position: { x: 60, y: 40 } });
  await page.mouse.down();
  const box = await lane("review").boundingBox();
  await page.mouse.move(box.x + 60, box.y + 200, { steps: 6 });
  await page.mouse.move(box.x + 90, box.y + 210, { steps: 3 });
  await page.waitForFunction(() => document.querySelector('[data-lane="review"][data-target="true"]'));
  assert.deepEqual(await lane("review").locator(".kb-section > .text-primary").allInnerTexts().then(all => all.map(text => text.slice(0, 4))), ["Seen"]);
  await shot("parts-drop");
  await page.mouse.up();
  await lane("todo").getByText(exported).waitFor({ state: "detached" });
  await reads("review", [...top.slice(0, 3), tucked(3)]);
  // With nothing else in Review, a folded Seen leaves the column empty above it.
  await page.reload();
  await card(gallery).waitFor();
  for (const id of ["t4", "t5"]) await patch(id, null);
  for (const id of ["t6", "t7", "t8"]) await patch(id, { lastVisitedAt: now() });
  await reads("review", [tucked(3)]);
  await lane("review").getByText("All caught up").waitFor();

  // Snoozed threads sit below To do, soonest first, and count nowhere else.
  await scenario("parts");
  await patch("t7", { snoozedAt: now(), snoozedUntil: "9999-12-31T23:59:59.000Z" });
  await patch("t8", { snoozedAt: now(), snoozedUntil: ahead(125) });
  await patch("t3", { snoozedAt: now(), snoozedUntil: ahead(12.5) });
  const [digest, plans] = ["Prepare the weekly digest", ["Check invoice totals", "Plan the winter collection"]];
  await reads("todo", [...plans, "Snoozed 3", digest, images, exported]);
  const drafts = await lane("todo").locator("[data-kb-id^='draft:']").count();
  assert.deepEqual([await count("todo"), await count("running"), await count("review")], [String(2 + drafts), "1", "3"]);
  assert.match(await card(digest).innerText(), /1[23]m[^]*Orchard[^]*until[^]*Working/);
  assert.match(await card(images).innerText(), /3h/);
  assert.match(await card(exported).innerText(), /∞[^]*until you wake it/);
  assert.equal(await card(digest).getAttribute("draggable"), "false");
  assert.equal(await button("Organise " + digest).count(), 0);
  await shot("parts-snoozed");
  const next = board.locator(".kb-next");
  for (const path of ["/local/t4", "/local/t5", "/local/t6", "/local/t4"]) {
    await next.click();
    await back.waitFor();
    assert.equal(new URL(page.url()).pathname, path);
    await back.click();
  }
  // Arrow keys go on into the rows, and a search finds them by that word.
  await lane("todo").locator("[data-kb-id]:not([data-snoozed='true']) .kb-open").last().focus();
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(() => document.activeElement?.closest("[data-kb-id]")?.dataset.kbId === "local:t3");
  await lane("todo").getByRole("button", { name: /^Snoozed 3/ }).click();
  const asleep = lane("todo").locator(".kb-hidden");
  await asleep.getByText(/^next (at )?\S/).waitFor();
  assert.match(await asleep.innerText(), /^3 hidden · next /);
  await shot("parts-folded");
  await search.fill("snoozed");
  await reads("todo", ["Snoozed 3", digest, images, exported]);
  assert.equal(await lane("todo").getByText("No matches").count(), 0);
  await search.press("Escape");
  await board.locator(".kb-filters button").filter({ hasText: "Approvals" }).click();
  await reads("todo", []);
  await board.locator(".kb-filters button").filter({ hasText: "Approvals" }).click();
  await reads("todo", [...plans, "Snoozed 3 " + await asleep.innerText()]);
  await button("Collapse To do").click();
  assert.equal(await lane("todo").locator(".kb-asleep").innerText(), "3");
  await shot("parts-rail");
  await button("Expand To do").click();
  await lane("todo").getByRole("button", { name: /^Snoozed 3/ }).click();

  // What a limit's snooze leads to depends on whether T3 resumes the run.
  const [stop, reset] = [now(), ahead(65)];
  const limited = { runtime: { status: "failed", activeRunId: null, providerInstanceId: "codex", lastErrorClass: "usage_limit", usageLimitResetAt: reset },
    latestRun: { runId: "r8", status: "failed", completedAt: stop }, snoozedAt: now() };
  for (const [autoResume, snoozedUntil, text] of [[true, reset, /resumes (at|tomorrow)/], [true, ahead(3000), /resumes /],
    [false, reset, /back to Review (at|tomorrow)/], [true, ahead(30), /back to Review /]]) {
    await patch("t8", { ...limited, snoozedUntil, limitRecovery: { runId: "r8", resetAt: reset, autoResume } });
    await card(images).getByText(text).waitFor();
    await card(images).getByText("Limited").waitFor();
  }

  // Waking and renaming are T3's own, from its menu. A snooze that ends by itself returns the card as woken.
  await page.evaluate(() => window.commands.splice(0));
  await card(exported).click({ button: "right" });
  await item("Rename…").click();
  await page.getByRole("textbox", { name: "Thread title" }).fill("Renamed in its sleep");
  await page.keyboard.press("Enter");
  await card("Renamed in its sleep").click({ button: "right" });
  await item("Wake").click();
  await lane("review").getByText("Renamed in its sleep").waitFor();
  assert.equal(await page.evaluate(() => window.commands.length), 2);
  await patch("t8", { runtime: null, latestRun: { runId: "r8", status: "completed", completedAt: stop }, lastVisitedAt: now(), snoozedUntil: ahead(0.03) });
  await lane("review").getByText("Woke").waitFor();

  // Each part can be turned off in Settings while the board stays open behind it, and a refusal changes nothing.
  await patch("t8", { snoozedAt: now(), snoozedUntil: ahead(60) });
  await board.locator(".kb-usage").waitFor();
  const modal = page.locator("[data-app-modal]");
  const settings = async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByTestId("command-palette").getByText("Open settings", { exact: true }).first().click();
    await modal.getByText("Threadwall", { exact: true }).first().click();
    await page.getByRole("switch", { name: "Review sections" }).waitFor();
  };
  const close = async () => { await page.keyboard.press("Escape"); await modal.waitFor({ state: "detached" }); await card(gallery).waitFor(); };
  const flip = (name, on) => page.getByRole("switch", { name }).click().then(() => page.waitForFunction(([label, value]) =>
    document.querySelector(`[role="switch"][aria-label="${label}"]`).getAttribute("aria-checked") === value, [name, String(on)]));
  const parts = [["Review sections", "sections"], ["Snoozed threads", "snoozed"], ["Provider usage", "usage"]];
  await settings();
  await shot("parts-settings");
  for (const [name, key] of parts) { await flip(name, false); assert.equal(await saved(key), false); }
  await close();
  assert.equal(await board.locator(".kb-section, .kb-usage, [data-snoozed='true']").count(), 0);
  assert.equal(await card(images).count(), 0);
  // The board's own choices leave the switches alone.
  await button("Board options").click();
  await item("Restore automatic placement").click();
  assert.deepEqual(await Promise.all(parts.map(([, key]) => saved(key))), [false, false, false]);
  await settings();
  await page.getByRole("button", { name: "Reset Snoozed threads to default" }).click();
  for (const name of ["Review sections", "Provider usage"]) await flip(name, true);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.accept = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      if (key === "threadwall.view.v1") throw new DOMException("Full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page.getByRole("switch", { name: "Provider usage" }).click();
  await page.getByRole("alert").filter({ hasText: "Could not save" }).waitFor();
  assert.equal(await page.getByRole("switch", { name: "Provider usage" }).getAttribute("aria-checked"), "true");
  await page.evaluate(() => window.accept());
  await close();
  await card(images).waitFor();
  await board.locator(".kb-usage").waitFor();

  // What the board could not save yet joins a switch that can be saved, and the warning goes.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.accept = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      if (key === "threadwall.view.v1") throw new DOMException("Full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await button("Collapse Settled").click();
  const warning = board.getByText(/until T3 Code reloads/);
  await warning.waitFor();
  assert.equal(await saved("foldDone"), false);
  await page.evaluate(() => window.accept());
  await settings();
  await flip("Provider usage", false);
  await flip("Provider usage", true);
  await close();
  await warning.waitFor({ state: "detached" });
  assert.equal(await saved("foldDone"), true);
  await button("Expand Settled").click();

  // Settings' own search still finds the page by the general word for such a board.
  await settings();
  await page.keyboard.press("/");
  await page.keyboard.type("kanban");
  await page.getByLabel("Settings search results").getByText("Threadwall").first().waitFor();
  await page.keyboard.press("Escape");

  // A first page full of requests leaves the heading of a folded Seen in sight.
  await scenario("many");
  await read();
  await lane("review").getByRole("button", { name: /^Show \d+ more/ }).click();
  await fold(2);
  await page.reload();
  await card("Approval 1").first().waitFor();
  await read();
  const tail = text => page.waitForFunction(wanted => [...document.querySelectorAll('[data-lane="review"] .kb-section')]
    .at(-1)?.innerText.replace(/\s+/g, " ").trim() === wanted, text);
  await tail(tucked(2));
  assert.equal(await lane("review").locator(".kb-card").count(), 50);
  await search.fill("repair");
  await card(exported).locator(".kb-open").click();
  await back.click();
  await search.fill("");
  await lane("review").getByText("Approval 1").first().waitFor();
  await tail(tucked(2));
  assert.equal(await lane("review").locator(".kb-card").count(), 50);

  // Snoozed threads come a page at a time, as in every column.
  await page.evaluate(until => { for (let i = 0; i < 55; i++) window.patchThread("u" + i, {
    hasPendingApprovals: false, snoozedAt: new Date().toISOString(), snoozedUntil: until }); }, ahead(90));
  const naps = lane("todo").locator("[data-snoozed='true']");
  await lane("todo").getByRole("button", { name: "Snoozed 55" }).waitFor();
  assert.equal(await naps.count(), 50);
  await lane("todo").getByRole("button", { name: "Show 5 more" }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-snoozed='true']").length === 55);
}
