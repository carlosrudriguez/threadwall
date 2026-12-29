/**
 * Check where outcomes and settling put a card.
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
  assert.equal(await lane("review").locator(".kb-count").textContent(), "255");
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
