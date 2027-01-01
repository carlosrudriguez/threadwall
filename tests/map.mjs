/**
 * Check the route map's parts in the offline app: who is marked as an orchestrator, and what its prompt box sends.
 * Runs inside the browser suite against T3's own composer, with synthetic records in place of its server.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { themeFile, themeIds } from "../scripts/build-themes.mjs";
import { boardFills, origin, shortcut, threadFills } from "./build-harness.mjs";

const MARKS = "threadwall.orchestrators.v1";

/** A card says it belongs to an orchestrator for as long as its toggle and the setting are both on. */
export async function badgeTest({ page, board, card, scenario, settled, capture }) {
  const mark = ids => page.evaluate(([key, list]) => localStorage.setItem(key,
    JSON.stringify(Object.fromEntries(list.map(id => [id, { told: true }])))), [MARKS, ids]);
  const badges = expected => page.waitForFunction(count =>
    [...document.querySelectorAll(".kb-cue")].filter(cue => cue.textContent === "Orchestrator").length === count, expected);
  await mark(["local:t0", "draft:example"]);
  await scenario("draft");
  await badges(2);
  for (const title of ["Plan the winter collection", "First draft"]) {
    await card(title).locator(".kb-cue", { hasText: "Orchestrator" }).locator("svg").waitFor();
    assert.match(await card(title).locator(".kb-open").getAttribute("aria-label"), /, Orchestrator$/);
  }
  const wake = new Date(Date.now() + 7200000).toISOString();
  await page.evaluate(until => window.patchThread("t0", { snoozedAt: new Date().toISOString(), snoozedUntil: until }), wake);
  await badges(1);
  await page.evaluate(() => window.patchThread("t0", { snoozedAt: null, snoozedUntil: null }));
  await badges(2);

  // A saved view can be large, so the cards do not each decode it.
  const decodes = await page.evaluate(async () => {
    const [parse, view] = [JSON.parse, JSON.stringify({ map: true, ranks: { heavy: "2027-01-01T00:00:00.000Z" } })];
    let count = 0;
    JSON.parse = (...args) => { if (args[0] === view) count++; return parse(...args); };
    localStorage.setItem("threadwall.view.v1", view);
    window.dispatchEvent(new StorageEvent("storage", { key: "threadwall.view.v1", storageArea: localStorage }));
    await new Promise(done => setTimeout(done, 300));
    JSON.parse = parse;
    localStorage.removeItem("threadwall.view.v1");
    return [count, document.querySelectorAll(".kb-card").length];
  });
  assert.ok(decodes[0] > 0 && decodes[0] < decodes[1], "Cards decode the saved view: " + decodes);

  // The setting takes the badge away at once, and keeps who was marked.
  const part = page.getByRole("switch", { name: "Route map" });
  await page.goto(origin + "/settings/threadwall?draft");
  await board.waitFor();
  await badges(2);
  await part.click();
  await badges(0);
  await part.click();
  await badges(2);

  // What the device holds is never trusted.
  for (const stored of ["{", "[]", "7", '{"local:t0":null,"local:t1":{"told":"yes"}}']) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [MARKS, stored]);
    await scenario("draft");
    await badges(stored.includes("t1") ? 1 : 0);
  }

  // It is a small badge in every look, alone or after other cues, and those stay plain text with a dot between them.
  await mark(["local:t0", "local:t7", "draft:example"]);
  await scenario("draft");
  await badges(3);
  await card("Repair the export").hover();
  await page.getByRole("button", { name: "Organise Repair the export" }).click();
  await page.getByRole("menuitem", { name: "Move to To do" }).click();
  await card("Repair the export").locator(".kb-cue", { hasText: "Moved from Review" }).waitFor();
  await page.mouse.move(1, 1);
  const looks = [null, ...themeIds.map(id => JSON.parse(readFileSync(themeFile(id), "utf8")))];
  for (const compact of [false, true]) {
    if (compact) {
      await board.getByRole("button", { name: "Board options" }).click();
      await page.getByText("Compact cards", { exact: true }).click();
      await page.keyboard.press("Escape");
      await page.locator('.kb-root[data-compact="true"]').waitFor();
    }
    for (const [look, mode, width] of looks.flatMap((_, at) => ["light", "dark"].flatMap(mode => [1440, 420].map(width => [at, mode, width])))) {
      const name = ["badge", look ? themeIds[look - 1] : "stock", mode, width, ...(compact ? ["compact"] : [])].join("-");
      await page.setViewportSize({ width, height: 860 });
      assert.ok(await page.evaluate(([file, appearance]) => window.applyTheme(file, appearance), [looks[look], mode]));
      if (capture) { await settled(); await page.screenshot({ path: join(capture, name + ".png") }); }
      const drawn = await page.evaluate(() => [...document.querySelectorAll(".kb-cues")].map(row => [...row.children].map(cue => {
        const [style, icon, box] = [getComputedStyle(cue), cue.querySelector("svg")?.getBoundingClientRect(), cue.getBoundingClientRect()];
        const clear = colour => /^rgba\(.*, 0\)$|^transparent$|\/ 0\)$/.test(colour);
        return { text: cue.textContent, badge: cue.dataset.slot === "badge", type: parseFloat(style.fontSize), icon: icon?.height,
          height: box.height, caption: parseFloat(getComputedStyle(row).fontSize), line: parseFloat(getComputedStyle(row).lineHeight),
          // A tint alone is lost on a white card, so the badge needs an edge.
          edge: parseFloat(style.borderTopWidth) > 0 && !clear(style.borderTopColor),
          room: Math.min(...[...row.children].map(other => box.top - other.getBoundingClientRect().bottom).filter(gap => gap > -1)),
          dot: getComputedStyle(cue, "::before").content.includes("·"), inside: box.right <= row.getBoundingClientRect().right + 1 };
      })));
      const cues = drawn.flat();
      const marked = cues.filter(cue => cue.text === "Orchestrator");
      assert.equal(marked.length, 3);
      for (const cue of marked) {
        assert.ok(cue.badge && cue.edge && !cue.dot && cue.inside && cue.room >= 2 && cue.type < cue.caption && cue.height <= cue.line &&
          cue.icon >= cue.type && cue.icon <= 1.25 * cue.type, name + " is not a small badge: " + JSON.stringify(cue));
      }
      const others = drawn.find(row => row.length === 3);
      assert.deepEqual(others.map(cue => [cue.text, cue.badge, cue.dot]),
        [["Moved from Review", false, false], ["Unsent reply", false, true], ["Orchestrator", true, false]]);
      assert.ok(others.slice(0, 2).every(cue => cue.type === cue.caption && !cue.edge), name + " changes the other cues");
    }
  }
  await page.evaluate(() => window.applyTheme(null, "light"));
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.evaluate(() => localStorage.removeItem("threadwall.view.v1"));
  await page.evaluate(key => localStorage.removeItem(key), MARKS);
}

const plans = sent => (sent?.message.context?.records ?? []).filter(record => record.kind === "route-plan");

/** The Orchestrator option sends its instructions with the next message, once, and never on its own. */
export async function routeToggleTest({ page, board, card, back, scenario, settled, capture }) {
  const composer = page.getByTestId("composer-editor");
  const toggle = page.getByRole("button", { name: "Orchestrator", exact: true });
  const marks = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}"), MARKS);
  const pressed = expected => page.waitForFunction(wanted =>
    document.querySelector(".kb-orchestrate")?.getAttribute("aria-pressed") === wanted, String(expected));
  const last = () => page.evaluate(() => window.sent.at(-1));
  /** Types a message, sends it, and returns what T3 would hand to its server. */
  const send = async text => {
    const count = await page.evaluate(() => window.sent.length);
    await composer.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
    await page.keyboard.press("Enter");
    await page.waitForFunction(before => window.sent.length > before, count);
    return last();
  };
  const go = path => page.goto(origin + path + "?agents");
  await page.evaluate(key => localStorage.removeItem(key), MARKS);
  await scenario("agents");

  // Off to begin with, and then nothing about a message changes.
  await go("/local/t7");
  await pressed(false);
  assert.deepEqual(plans(await send("Ordinary message")), []);
  assert.equal((await last()).message.text, "Ordinary message");

  // On: the next message carries the instructions as T3 itself would pass them to the agent, and no later one does.
  await toggle.click();
  await pressed(true);
  assert.deepEqual(await marks(), { "local:t7": { told: false } });
  await page.evaluate(() => { window.hold = new Promise(done => { window.release = done; }); });
  const first = await send("Start the release");
  assert.equal(plans(first).length, 1);
  const read = await page.evaluate(({ text, context }) => window.projectComposerContextForProvider({ text, records: context.records }), first.message);
  assert.match(read, /^Start the release/);
  for (const phrase of [".threadwall/t7.json", "You may act as an orchestrator", ".threadwall/.gitignore", "List every piece of work",
    "after holds the ids", "area and minutes are optional", "Record no other progress"]) assert.ok(read.includes(phrase), phrase + " is missing");
  // The sent message shows a chip that explains itself, not one that claims to be unavailable.
  const chip = page.locator('[data-slot="context-chip"]', { hasText: "Route plan" });
  await chip.waitFor();
  assert.equal(await chip.getAttribute("data-context-unresolved"), null);
  if (capture) { await settled(); await page.screenshot({ path: join(capture, "route-toggle.png") }); }
  // They count as given only once T3's server has the message.
  assert.deepEqual(await marks(), { "local:t7": { told: false } });
  await page.evaluate(() => { window.release(); window.hold = undefined; });
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))["local:t7"].told, MARKS);
  assert.deepEqual(plans(await send("And the next one")), []);
  await pressed(true);
  await back.click();
  await card("Repair the export").locator(".kb-cue", { hasText: "Orchestrator" }).waitFor();

  // Turned off and on again, it asks again. A command goes alone, and the message after it carries the chip.
  await go("/local/t7");
  await pressed(true);
  await toggle.click();
  await pressed(false);
  assert.deepEqual(await marks(), {});
  await toggle.click();
  assert.deepEqual(plans(await send("/compact")), []);
  assert.equal((await last()).message.text, "/compact");
  assert.equal(plans(await send("Carry on")).length, 1);

  // T3 takes feedback on an approval only without context, so the chip waits for the next message.
  await toggle.click();
  await toggle.click();
  await pressed(true);
  const before = await page.evaluate(() => { window.patchThread("t7", { approval: "ask" }); return window.sent.length; });
  await page.getByText("Tell the agent what to do instead").or(page.getByRole("button", { name: /^(Approve|Allow|Decline)/ })).first().waitFor();
  await composer.click();
  await page.keyboard.insertText("Use the other branch");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.commands.some(({ feedback }) => feedback === "Use the other branch"), null, { timeout: 5000 })
    .catch(() => assert.fail("The chip blocks feedback on an approval"));
  assert.equal(await page.evaluate(() => window.sent.length), before);
  assert.deepEqual(await marks(), { "local:t7": { told: false } });
  assert.equal(plans(await send("After the approval")).length, 1);

  // A device that refuses the choice says so, and the option stays as it was.
  await go("/local/t8");
  await pressed(false);
  await page.evaluate(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error("Full"); }; });
  await toggle.click();
  await page.getByText("Could not turn on Orchestrator").waitFor();
  await pressed(false);
  await page.evaluate(() => { Storage.prototype.setItem = window.setItem; });

  // A new thread keeps its choice when its first message fails, and the next try carries the chip to the thread it makes.
  await go("/draft/example");
  await pressed(false);
  await toggle.click();
  await pressed(true);
  await page.evaluate(() => { window.refuse = true; });
  assert.equal(plans(await send("Plan the launch")).length, 1);
  await page.waitForFunction(() => document.querySelector('[data-testid="composer-editor"]')?.textContent.includes("Plan the launch"));
  assert.doesNotMatch(await composer.textContent(), /Route plan/);
  await pressed(true);
  assert.deepEqual(await marks(), { "local:t7": { told: true }, "draft:example": { told: false } });
  await page.evaluate(() => { window.refuse = false; });
  const launched = await send("Plan the launch");
  assert.equal(plans(launched).length, 1);
  assert.match(plans(launched)[0].payload.file, /^\.threadwall\/[\w-]+\.json$/);
  const key = "local:" + launched.threadId;
  await page.waitForFunction(([name, id]) => JSON.parse(localStorage.getItem(name))[id]?.told, [MARKS, key]);
  assert.deepEqual(Object.keys(await marks()), ["local:t7", key]);

  // A command as the first message moves the choice to the thread too, and leaves the chip for the next message.
  await page.evaluate(name => localStorage.removeItem(name), MARKS);
  await go("/draft/example");
  await toggle.click();
  await pressed(true);
  const command = await send("/review the plan");
  assert.deepEqual(plans(command), []);
  await page.waitForFunction(([name, id]) => JSON.parse(localStorage.getItem(name))[id]?.told === false, [MARKS, "local:" + command.threadId]);

  // Several models start several threads, which one plan cannot serve. The choice comes back with a single model.
  await page.evaluate(name => localStorage.removeItem(name), MARKS);
  await go("/draft/example");
  await toggle.click();
  await pressed(true);
  const models = ["codex", "claudeAgent"].map(instanceId => ({ instanceId, model: instanceId + "-one" }));
  await page.evaluate(list => window.selectModels("draft-thread", list), models);
  await pressed(false);
  assert.equal(await toggle.getAttribute("aria-disabled"), "true");
  await toggle.click({ force: true });
  await pressed(false);
  await page.mouse.move(1, 1);
  await toggle.hover({ force: true });
  await page.getByText("Choose one model to use Orchestrator").waitFor();
  await page.evaluate(() => window.selectModels("draft-thread", null));
  await pressed(true);
  await page.evaluate(name => localStorage.removeItem(name), MARKS);

  // The option shares the row with T3's controls at every width, also beside the permissions and in the widest type.
  const form = page.locator("[data-chat-composer-form]");
  await go("/local/t7");
  await pressed(false);
  await page.evaluate(() => window.patchThread("t7", { runtimeMode: "approval-required" }));
  const terminal = JSON.parse(readFileSync(themeFile("threadwall-terminal"), "utf8"));
  terminal.css += " [data-composer-control-label] { text-transform: uppercase; }";
  for (const theme of [null, terminal]) {
    assert.ok(await page.evaluate(file => window.applyTheme(file, "dark"), theme));
    for (const width of [320, 480, 760]) {
      await page.setViewportSize({ width: width + 40, height: 780 });
      await composer.click();
      const edge = await form.evaluate(node => innerWidth - node.getBoundingClientRect().width);
      await page.setViewportSize({ width: Math.round(width + edge), height: 780 });
      await settled();
      if (capture) await page.screenshot({ path: join(capture, `toggle-${theme ? "terminal" : "stock"}-${width}.png`) });
      const at = await form.evaluate(node => {
        const shown = n => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !n.closest("[inert], [aria-hidden=true]");
        const { left, right } = node.getBoundingClientRect();
        const boxes = [...node.querySelectorAll("button")].filter(shown).map(n => ({ name: n.getAttribute("aria-label") ?? n.textContent, box: n.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0);
        const clash = boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b => a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 &&
          a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1).map(b => a.name + " over " + b.name));
        return { width: right - left, names: boxes.map(b => b.name), clash,
          out: boxes.filter(({ box }) => box.left < left - 1 || box.right > right + 1).map(b => b.name) };
      });
      assert.ok(at.names.includes("Orchestrator") && at.names.some(name => /^Permissions|^More composer/.test(name)) && !at.clash.length && !at.out.length,
        `The prompt box does not fit at ${width} px: ` + JSON.stringify(at));
    }
  }
  await page.setViewportSize({ width: 1440, height: 860 });

  // The word lights up with its icon and stays readable, although themes colour the label itself. Off, it is like T3's other labels.
  const colours = () => toggle.evaluate(button => {
    const word = button.querySelector("[data-composer-control-label]");
    const other = [...document.querySelectorAll("[data-chat-composer-form] [data-composer-control-label]")].find(node => !button.contains(node));
    const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const light = (...layers) => {
      for (const layer of layers) { canvas.fillStyle = layer; canvas.fillRect(0, 0, 1, 1); }
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const colour = node => getComputedStyle(node).color;
    const back = [getComputedStyle(document.body).backgroundColor, getComputedStyle(button).backgroundColor];
    const [low, high] = [light(...back), light(...back, colour(word))].sort((a, b) => a - b);
    return { word: colour(word), icon: colour(button.querySelector("svg")), other: colour(other), contrast: (high + .05) / (low + .05) };
  });
  const files = ["spaceship", "terminal", "earth"].map(name => JSON.parse(readFileSync(themeFile("threadwall-" + name), "utf8")));
  const uneven = [];
  for (const theme of [null, ...files]) for (const mode of ["light", "dark"]) {
    assert.ok(await page.evaluate(([file, look]) => window.applyTheme(file, look), [theme, mode]));
    for (const on of [false, true]) {
      if (await toggle.getAttribute("aria-pressed") !== String(on)) await toggle.click();
      await pressed(on);
      await page.mouse.move(1, 1);
      await settled();
      const name = `${theme?.name ?? "Stock"} ${mode} ${on ? "on" : "off"}`, seen = await colours();
      if (capture) await form.screenshot({ path: join(capture, `word-${name.replaceAll(" ", "-").toLowerCase()}.png`) });
      if (on ? seen.word !== seen.icon || seen.contrast < 4.5 : seen.word !== seen.other) uneven.push(name + ": " + JSON.stringify(seen));
    }
  }
  assert.deepEqual(uneven, [], "The word does not match its icon, or is hard to read");
  await toggle.click();
  await pressed(false);
  await page.evaluate(() => window.applyTheme(null, "light"));

  // Without the setting, or without Threadwall, the prompt box is T3's own and a marked thread sends nothing extra.
  const own = async () => {
    await composer.waitFor();
    await toggle.waitFor({ state: "detached" });
    assert.equal(await form.locator('[data-resting-block="orchestrator"], [class*="kb-"]').count(), 0);
  };
  const setMark = () => page.evaluate(name => localStorage.setItem(name, '{"local:t7":{"told":false}}'), MARKS);
  await setMark();
  await page.evaluate(() => localStorage.setItem("threadwall.view.v1", '{"map":false}'));
  await go("/local/t7");
  await own();
  assert.deepEqual(plans(await send("Without the setting")), []);
  await page.evaluate(() => localStorage.removeItem("threadwall.view.v1"));
  await go("/local/t7");
  await pressed(true);
  await page.keyboard.press(shortcut);
  await own();
  assert.deepEqual(plans(await send("Without Threadwall")), []);
  await page.keyboard.press(shortcut);
  await page.evaluate(name => localStorage.removeItem(name), MARKS);
}

const planFile = (items, version = 1) => JSON.stringify({ version, items });
const after = (...ids) => ({ after: ids });
/** The synthetic orchestrator, its threads and its plan, as they are when the page loads. */
const fleetOf = async ({ page, scenario }, threads, plans = {}, marks = { "local:boss": { told: true } }) => {
  await page.evaluate(([fleet, files, key, kept]) => {
    sessionStorage.setItem("fleet", JSON.stringify(fleet));
    sessionStorage.setItem("plans", JSON.stringify(Object.fromEntries(Object.entries(files).map(([id, text]) => [`/work/${id}.json`, text]))));
    localStorage.setItem(key, JSON.stringify(kept));
  }, [threads, plans, MARKS, marks]);
  await scenario("map");
};
const BOSS = "p0/.threadwall/boss";
const boss = { id: "boss", title: "Release orchestrator", state: "running" };
const crew = [boss,
  { id: "a", title: "Fix the failed downloads", state: "settled", from: "boss" },
  { id: "b", title: "Draw the map tiles", state: "unread", from: "boss" },
  { id: "c", title: "Cache the map tiles", state: "running", from: "boss" },
  { id: "old", title: "Choose the map style", state: "settled", from: "boss", gone: true },
  { id: "sub", title: "Check the licence", state: "done", from: "boss", subagent: "mcp", gone: true },
];
const work = [
  { id: "downloads", title: "Planned downloads", thread: "a", ...after() },
  { id: "style", title: "Planned style", thread: "old", ...after() },
  { id: "licence", title: "Planned licence", thread: "sub", ...after() },
  { id: "tiles", title: "Planned tiles", thread: "b", ...after("downloads", "style") },
  { id: "cache", title: "Planned cache", thread: "c", ...after("tiles") },
  { id: "offline", title: "Offline maps", ...after("cache") },
  { id: "beta", title: "Beta build", ...after("offline", "tiles") },
  { id: "notes", title: "Write the notes", ...after() },
  { id: "lost", title: "Lost thread", thread: "nowhere", ...after("beta") },
];

/** The map draws an orchestrator's plan from live threads, and reads nothing unless it is asked to. */
export async function mapTest({ page, board, card, back, scenario, settled, capture }) {
  const setup = (...args) => fleetOf({ page, scenario }, ...args);
  const tools = page.locator(".kb-tools");
  const toMap = tools.getByRole("button", { name: "Map", exact: true });
  const toColumns = tools.getByRole("button", { name: "Columns", exact: true });
  const map = page.locator(".kb-map");
  const item = title => map.locator(".kb-map-card", { hasText: title });
  const says = text => map.getByText(text).first().waitFor();
  const asked = () => page.evaluate(() => [window.reads, window.asked]);
  const show = async () => { await toMap.click(); await map.waitFor(); };
  const gone = button => button.waitFor({ state: "detached" });
  const shot = async name => { if (capture) { await settled(); await page.screenshot({ path: join(capture, name + ".png") }); } };

  // Only a marked thread, or one that started two others, is an orchestrator. A provider's own helpers never count.
  await setup([], {}, {});
  assert.equal(await toMap.count(), 0);
  await setup([boss, { id: "a", title: "Only one", from: "boss" }, ...["x", "y", "z"].map(id => ({ id, title: "Helper " + id, state: "running", from: "boss", subagent: "provider" }))], {}, {});
  await page.waitForFunction(() => window.asked.length === 1);
  await settled();
  assert.equal(await toMap.count(), 0);
  await setup(crew.slice(0, 3), {}, {});
  await toMap.waitFor();
  assert.deepEqual(await asked(), [[], ["b", "a"]].map(list => list.toSorted()));
  // Once seen to start others, it keeps its map, although T3 stops listing helpers that rest.
  await page.evaluate(only => sessionStorage.setItem("fleet", JSON.stringify(only)), [boss]);
  await page.reload();
  await toMap.waitFor();
  assert.equal(await page.locator(".kb-cue", { hasText: "Orchestrator" }).count(), 0);
  await setup([boss]);
  await toMap.waitFor();
  assert.deepEqual(await asked(), [[], []]);

  // Without the setting there is no button, and nothing is read or looked up.
  await setup(crew, { [BOSS]: planFile(work) });
  await page.evaluate(() => localStorage.setItem("threadwall.view.v1", '{"map":false,"layout":"map"}'));
  await page.reload();
  await card("Draw the map tiles").waitFor();
  await settled();
  assert.deepEqual([await toMap.count(), await map.count(), await asked()], [0, 0, [[], []]]);

  // The plan joins T3's threads: an old settled one, a finished helper and a wrong id included.
  await setup(crew, { [BOSS]: planFile(work) });
  await page.locator(".kb-search input").fill("map");
  await toMap.waitFor();
  assert.deepEqual((await asked())[0], []);
  await show();
  await item("Draw the map tiles").waitFor();
  await boardFills(page);
  assert.equal(await card("Draw the map tiles").isVisible(), false);
  for (const control of [".kb-search", ".kb-filters", ".kb-project"]) assert.equal(await page.locator(control).count(), 0);
  await says("3 settled · 1 working · 1 review · 3 to do · 1 not found");
  await says("1 step can start now. Review Draw the map tiles first: it holds up 4.");
  await says("Critical route · 5 left");
  const drawn = () => map.locator(".kb-map-stage .kb-map-card").evaluateAll(cards => cards.map(node => [
    node.querySelector(".kb-map-name").textContent, node.querySelector(".kb-map-state").textContent, node.dataset.critical]));
  assert.deepEqual(await drawn(), [["Draw the map tiles", "Review", "true"], ["Cache the map tiles", "Working · started early", "true"],
    ["Offline maps", "Waits for 1 · no thread", "true"], ["Beta build", "Waits for 2 · no thread", "true"], ["Lost thread", "Thread not found", "true"]]);
  await says("No connection recorded");
  // A thread is a solid card with an icon. A step without one is hollow and says so.
  await says("5 threads and 3 steps: 3 settled");
  const kinds = await map.locator(".kb-map-card").evaluateAll(cards => cards.map(node => {
    const [style, state] = [getComputedStyle(node), node.querySelector(".kb-map-state")];
    return [node.querySelector(".kb-map-name").textContent, node.dataset.thread, !!node.querySelector("svg"), style.borderTopStyle,
      style.backgroundColor === "rgba(0, 0, 0, 0)", state.scrollWidth <= state.clientWidth];
  }));
  const [solid, hollow] = [["true", true, "solid", false, true], ["false", false, "dashed", true, true]];
  assert.deepEqual(kinds, [["Draw the map tiles", ...solid], ["Cache the map tiles", ...solid], ["Offline maps", ...hollow], ["Beta build", ...hollow],
    ["Lost thread", ...hollow], ["Write the notes", ...hollow]]);
  assert.match(await item("Write the notes").textContent(), /Ready · no thread$/);
  assert.deepEqual(await map.locator(".kb-map-head").allTextContents(), ["Now", "Next", "Step 3", "Step 4", "Step 5"]);
  await shot("map");
  await map.getByText("3 settled", { exact: true }).click();
  for (const title of ["Fix the failed downloads", "Choose the map style", "Check the licence"]) await map.getByText(title, { exact: true }).waitFor();

  // A card explains itself and lights its chain. Escape, Show all and a second click let go of it.
  await item("Offline maps").click();
  await says("Offline maps waits for Cache the map tiles. Holds up 2: Beta build and Lost thread.");
  assert.equal(await map.getByRole("button", { name: "Open thread" }).count(), 0);
  assert.equal(await item("Offline maps").getAttribute("aria-pressed"), "true");
  await item("Draw the map tiles").click();
  await says("Draw the map tiles is not waiting for anything. 2 earlier items are settled. Holds up 4: Cache the map tiles, Offline maps, Beta build and Lost thread.");
  await page.keyboard.press("Escape");
  await says("1 step can start now.");
  assert.equal(await item("Draw the map tiles").evaluate(node => node === document.activeElement), true);
  await item("Write the notes").click();
  assert.equal(await map.locator(".kb-map-stage .kb-map-card:not([data-lit])").count(), 5);
  await map.getByRole("button", { name: "Show all" }).press("Enter");
  await says("1 step can start now.");
  assert.equal(await item("Write the notes").evaluate(node => node === document.activeElement), true);

  // By keyboard alone: arrows move between cards, Enter selects and then opens. Back returns to the same map.
  await item("Draw the map tiles").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await item("Cache the map tiles").evaluate(node => node === document.activeElement), true);
  await page.setViewportSize({ width: 800, height: 560 });
  await map.locator(".kb-map-scroll").evaluate(node => node.scrollTo(120, 0));
  await page.keyboard.press("Enter");
  await says("Cache the map tiles waits for Draw the map tiles.");
  await page.keyboard.press("Enter");
  await page.waitForURL(origin + "/local/c*");
  await threadFills(page);
  await back.click();
  await says("Cache the map tiles waits for Draw the map tiles.");
  assert.equal(await map.locator(".kb-map-scroll").evaluate(node => node.scrollLeft), 120);
  assert.equal(await item("Cache the map tiles").evaluate(node => node === document.activeElement), true);
  await item("Draw the map tiles").dblclick();
  await page.waitForURL(origin + "/local/b*");
  await back.click();
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.keyboard.press("Escape");

  // Live changes reach the map at once. Columns come back as they were, and the choice of view lasts.
  await page.evaluate(() => window.patchThread("b", { settledOverride: "settled", settledAt: new Date().toISOString() }));
  await says("4 settled · 1 working · 3 to do · 1 not found");
  assert.match(await item("Cache the map tiles").textContent(), /Working$/);
  await toColumns.press("Enter");
  await card("Cache the map tiles").waitFor();
  assert.equal(await toMap.evaluate(node => node === document.activeElement), true);
  assert.equal(await page.locator(".kb-search input").inputValue(), "map");
  await show();
  await page.goto(origin + "/?map");
  await item("Cache the map tiles").waitFor();

  // The plan is read again after the orchestrator has done something. A broken one leaves the last good one in place.
  const touch = () => page.evaluate(() => window.patchThread("boss", { updatedAt: new Date().toISOString() }));
  const path = "/work/p0/.threadwall/boss.json";
  await page.evaluate(([name, text]) => { window.plans[name] = text; }, [path, planFile([...work, { id: "new", title: "A late addition", ...after("beta") }])]);
  await touch();
  await item("A late addition").waitFor();
  await page.evaluate(name => { window.plans[name] = "{"; }, path);
  await touch();
  await says("The newest plan could not be understood, so this shows the last good one.");
  await item("A late addition").waitFor();
  assert.ok((await asked())[0].length <= 3, "The plan is read too often");
  await page.evaluate(() => window.setOnline(false));
  await says("The plan cannot be read from this computer right now. This is the last one it gave.");
  await item("A late addition").waitFor();
  await page.evaluate(() => window.setOnline(true));
  await page.evaluate(name => { delete window.plans[name]; }, path);
  await touch();
  await says("The plan file is gone. This is the last plan it held.");
  await item("A late addition").waitFor();

  // A thread may run on a linked computer, and one that does not answer holds up only its own threads.
  const far = (id, title, state, more) => ({ id, title, state, from: "boss", environmentId: "away", ...more });
  await setup([boss, far("site", "Translate the site", "running"), far("print", "Print the posters", "settled", { gone: true })],
    { [BOSS]: planFile([{ id: "s", title: "Site", thread: "site", ...after() }, { id: "p", title: "Posters", thread: "print", ...after() }]) });
  await show();
  await says("2 threads: 1 settled · 1 working");
  await item("Translate the site").waitFor();
  await page.evaluate(() => sessionStorage.setItem("slow", "away"));
  await setup([...crew, ...Array.from({ length: 9 }, (_, n) => far("far" + n, "Far " + n, "running"))], { [BOSS]: planFile(work) });
  await show();
  await says("3 settled · 1 working · 1 review · 3 to do · 1 not checked");
  await page.evaluate(() => sessionStorage.removeItem("slow"));

  // Two ways at each of four steps make sixteen equal routes, which nobody needs to count.
  await setup([boss], { [BOSS]: planFile(Array.from({ length: 4 }, (_, n) => [{ id: "l" + n, title: "Left " + n, ...after(...n ? ["g" + (n - 1)] : []) },
    { id: "r" + n, title: "Right " + n, ...after(...n ? ["g" + (n - 1)] : []) }, { id: "g" + n, title: "Gate " + n, ...after("l" + n, "r" + n) }]).flat()) });
  await show();
  await says(/one of several equally long/);
  await says("12 steps: 12 to do");

  // Only T3 can say that a thread is gone. A lookup that fails says so, keeps an earlier answer, and is made again on reconnection.
  const idle = { id: "idle", title: "An idle helper", from: "boss", subagent: "mcp", gone: true };
  await setup([...crew, { ...idle, state: "unread" }], { [BOSS]: planFile([...work, { id: "idle", title: "Planned idle", thread: "idle", ...after() }]) });
  await toMap.waitFor();
  await page.evaluate(() => { window.failing = true; });
  await show();
  await says("1 settled · 1 working · 1 review · 3 to do · 4 not checked");
  assert.match(await item("Lost thread").textContent(), /Could not be checked$/);
  await shot("map-unchecked");
  await page.evaluate(() => { window.failing = false; window.setOnline(false); });
  await says("The plan cannot be read from this computer right now.");
  await page.evaluate(() => window.setOnline(true));
  await says("4 settled · 1 working · 1 review · 3 to do · 1 not found");
  const asks = (await asked())[1].length;
  await page.evaluate(() => { window.failing = true; const now = Date.now; Date.now = () => now() + 61000; });
  await touch();
  await page.waitForFunction(count => window.asked.length > count, asks);
  await settled();
  await says("4 settled · 1 working · 1 review · 3 to do · 1 not found");

  // Every way a plan can be absent says what to do.
  const message = async (plans, text, marks) => {
    await setup(crew, plans, marks);
    await show();
    await says(text);
    assert.equal(await map.locator(".kb-map-card").count(), 0);
  };
  await message({}, "No plan yet. The orchestrator writes it before it starts its first thread.");
  await message({}, "This thread is organising others. Turn on Orchestrator to see how they depend on each other.", {});
  for (const text of ["{", planFile(work, 2), ""]) await message({ [BOSS]: text }, "The plan file could not be understood. Ask the orchestrator to fix it.");
  await message({ [BOSS]: planFile([]) }, "The plan has no items yet.");
  await setup(crew, { [BOSS]: planFile(work) });
  await page.evaluate(() => window.setReadOnly(false, false));
  await show();
  await says("The plan cannot be read from this computer right now.");
  await setup(crew, { [BOSS]: planFile([{ id: "x", title: "First", ...after("z") }, { id: "y", title: "Second", ...after("x") }, { id: "z", title: "Third", ...after("y") }]) });
  await show();
  await says(/These items wait for each other: (First|Second|Third), (First|Second|Third) and (First|Second|Third)\. There is no critical route until the plan is fixed\./);

  // Two orchestrators stay apart, and one may have threads in several projects. Finished ones come last.
  await setup([...crew, { id: "d", title: "Translate the site", state: "running", from: "boss", project: "p2" },
    { id: "other", title: "Shop orchestrator", project: "p1", worktreePath: "/work/shop" }, { id: "past", title: "Past orchestrator", state: "settled" }], {
    [BOSS]: planFile([...work, { id: "site", title: "Site", thread: "d", ...after("beta") }]),
    "shop/.threadwall/other": planFile([{ id: "till", title: "Open the till", ...after() }]),
  }, { "local:boss": { told: true }, "local:other": { told: true }, "local:past": { told: true } });
  await show();
  const picker = tools.getByRole("button", { name: /^Orchestrator, / });
  const options = async () => { await picker.click(); await page.getByRole("menuitem").first().waitFor(); return page.getByRole("menuitem").allTextContents(); };
  assert.deepEqual((await options()).map(text => /Shop|Release|Past/.exec(text)[0]), ["Release", "Shop", "Past"]);
  await page.getByRole("menuitem", { name: /Release/ }).click();
  await item("Translate the site").waitFor();
  assert.equal(await item("Open the till").count(), 0);
  await picker.click();
  await page.getByRole("menuitem", { name: /Shop/ }).click();
  await item("Open the till").waitFor();
  assert.equal(await item("Translate the site").count(), 0);
  await page.reload();
  await item("Open the till").waitFor();
  // Without its last orchestrator the map makes way for the columns.
  await page.evaluate(key => { for (const id of ["boss", "other", "past"]) window.patchThread(id, null); localStorage.removeItem(key); }, MARKS);
  await gone(map);
  await boardFills(page);
  assert.equal(await toMap.count(), 0);

  // Long and right-to-left titles stay inside their cards, and only the map itself scrolls sideways.
  const long = "Anunciar la publicación en todas las tiendas ".repeat(3).trim();
  const many = Array.from({ length: 200 }, (_, n) => ({ id: "n" + n, title: n === 0 ? long : n === 1 ? "إعداد الخريطة للعمل دون اتصال" : "Task " + n,
    thread: "w" + n, after: n < 12 ? [] : ["n" + (n - 12), ...(n % 5 ? [] : ["n" + (n - 11)])] }));
  const states = near => many.map(({ title }, n) => ({ id: "w" + n, title, from: "boss",
    state: near ? n < 180 ? "settled" : "running" : n < 6 ? "running" : "todo" }));
  for (const near of [false, true]) {
    await setup([boss, ...states(near)], { [BOSS]: planFile(many) });
    await show();
    await map.locator(".kb-map-stage .kb-map-card").first().waitFor();
    for (const width of [360, 760, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await settled();
      await boardFills(page);
      const fit = await page.evaluate(() => {
        const wide = node => node.scrollWidth > node.clientWidth + 1;
        const cards = [...document.querySelectorAll(".kb-map-card")];
        return { page: wide(document.documentElement), map: wide(document.querySelector(".kb-map-body")), tools: wide(document.querySelector(".kb-tools")),
          cards: cards.filter(node => wide(node) || node.scrollHeight > node.clientHeight + 1).map(node => node.textContent) };
      });
      assert.deepEqual(fit, { page: false, map: false, tools: false, cards: [] });
      await shot(`map-200-${near ? "near" : "start"}-${width}`);
    }
    await page.setViewportSize({ width: 1440, height: 860 });
  }
  await page.evaluate(key => { localStorage.removeItem(key); localStorage.removeItem("threadwall.view.v1"); sessionStorage.removeItem("fleet"); sessionStorage.removeItem("plans"); }, MARKS);
}

/** A large plan is shown by area, and the map offers what is missing without ever sending it. */
export async function areasTest({ page, board, card, back, scenario, settled, capture }) {
  const map = page.locator(".kb-map");
  const areas = map.locator(".kb-area");
  const mode = name => map.getByRole("button", { name, exact: true });
  const marks = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), MARKS);
  const says = text => map.getByText(text).first().waitFor();
  const shot = async name => { if (capture) { await settled(); await page.screenshot({ path: join(capture, name + ".png") }); } };
  const pressed = name => page.waitForFunction(text => [...document.querySelectorAll(".kb-map button")].some(node => node.textContent === text
    && node.getAttribute("aria-pressed") === "true"), name);
  const resting = { ...boss, state: "done" };
  const helpers = ["a", "b"].map(id => ({ id, title: "Helper " + id, state: "running", from: "boss" }));
  /** One chain in each of three areas, tied together, with the first two items done by real threads. */
  const big = count => Array.from({ length: count }, (_, n) => ({ id: "n" + n, title: "Item " + n, ...(n < 2 && { thread: "ab"[n] }),
    ...(n % 4 < 3 && { area: ["Maps", "Shop", "Site"][n % 4] }), after: n < 4 ? [] : n % 9 ? ["n" + (n - 4)] : ["n" + (n - 4), "n" + (n - 5)] }));
  const show = async (items, marked = { "local:boss": { told: true } }) => {
    await fleetOf({ page, scenario }, [resting, ...helpers], items ? { [BOSS]: planFile(items) } : {}, marked);
    await page.locator(".kb-tools").getByRole("button", { name: "Map", exact: true }).click();
    await map.waitFor();
  };

  // Sixty unfinished items are drawn together, and one more brings the areas. That never changes under the reader.
  await show(big(60));
  await pressed("Whole plan");
  await map.locator(".kb-map-stage .kb-map-card").nth(20).waitFor();
  assert.equal(await areas.count(), 0);
  await show(big(61));
  await pressed("By area");
  await areas.first().waitFor();
  assert.deepEqual(await areas.evaluateAll(rows => rows.map(row => row.firstElementChild.textContent)), ["Maps", "Shop", "Site", "Other"]);
  assert.equal(await map.locator(".kb-areas circle").count(), 61);
  await shot("areas");
  await page.evaluate(now => window.patchThread("a", { runtime: null, latestRun: { runId: "a", status: "completed", completedAt: now }, lastVisitedAt: now,
    settledOverride: "settled", settledAt: now }), new Date().toISOString());
  await says("1 settled · 1 working · 59 to do");
  await pressed("By area");
  assert.equal(await map.locator('.kb-area[aria-pressed="true"]').evaluate(row => row.firstElementChild.textContent), "Maps");

  // Choosing an area draws its items, what they wait for and the critical route.
  const named = () => map.locator('.kb-map-stage .kb-map-card[data-guest="false"][data-critical="false"] .kb-map-name').allTextContents();
  await areas.filter({ hasText: "Site" }).click();
  await page.waitForFunction(() => document.querySelector('.kb-area[aria-pressed="true"]')?.textContent.startsWith("Site"));
  const site = (await named()).flatMap(text => /^Item (\d+)$/.exec(text)?.[1] ?? []);
  assert.ok(site.length > 5 && site.every(n => n % 4 === 2), "Another area's items look like its own: " + site);
  assert.ok(await map.locator('.kb-map-card[data-critical="true"]').count() > 3);
  await shot("areas-site");
  for (const width of [360, 760]) {
    await page.setViewportSize({ width, height: 780 });
    await settled();
    await boardFills(page);
    assert.ok(await page.evaluate(() => [".kb-map-body", ".kb-areas"].every(name => {
      const node = document.querySelector(name);
      return node.scrollWidth <= node.clientWidth + 1;
    })), "The areas do not fit at " + width);
    await shot("areas-" + width);
  }
  await page.setViewportSize({ width: 1440, height: 860 });

  // A choice by hand stays with this orchestrator, without marking a thread that is not one.
  await show(big(61), {});
  await mode("Whole plan").click();
  await pressed("Whole plan");
  assert.equal(await areas.count(), 0);
  assert.deepEqual(await marks(), { "local:boss": { started: true, view: "all" } });
  await page.reload();
  await pressed("Whole plan");
  await mode("By area").click();
  await areas.first().waitFor();
  assert.deepEqual(await marks(), { "local:boss": { started: true, view: "areas" } });
  await show(big(8), { "local:boss": { view: "areas" } });
  await areas.first().waitFor();
  assert.equal(await board.locator(".kb-cue", { hasText: "Orchestrator" }).count(), 0);
  await show(big(8).map(({ area, ...item }) => item));
  await map.locator(".kb-map-card").first().waitFor();
  assert.equal(await mode("By area").count(), 0);

  // A thread that organises others without the option is offered it. Nothing is sent: the plan goes with the next message.
  await show(null, {});
  await says("This thread is organising others. Turn on Orchestrator to see how they depend on each other.");
  await shot("map-reminder");
  await mode("Turn on Orchestrator").click();
  await says("The Route plan goes with your next message.");
  assert.deepEqual(await marks(), { "local:boss": { started: true, told: false } });
  assert.equal(await mode("Turn on Orchestrator").count(), 0);
  await mode("Open thread").click();
  await page.waitForURL(origin + "/local/boss*");
  await back.click();
  await says("The Route plan goes with your next message.");

  // Threads that the plan lacks are counted, once the orchestrator rests and two or more are missing.
  await show([{ id: "x", title: "Something else", after: ["nobody"] }]);
  await says("2 threads are not in the plan yet.");
  await says("1 part of the plan could not be used.");
  await mode("Ask for an update").click();
  await says("The Route plan goes with your next message.");
  assert.deepEqual(await marks(), { "local:boss": { told: false } });
  await page.evaluate(() => window.patchThread("boss", { latestRun: { runId: "now", status: "running", startedAt: new Date().toISOString(), completedAt: null } }));
  await page.evaluate(([key]) => localStorage.setItem(key, '{"local:boss":{"told":true}}'), [MARKS]);
  await page.evaluate(key => window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage })), MARKS);
  await map.getByText("The Route plan goes with your next message.").waitFor({ state: "detached" });
  assert.equal(await map.getByText("not in the plan yet").count(), 0);
  await page.evaluate(() => window.patchThread("boss", { latestRun: { runId: "now", status: "completed", completedAt: new Date().toISOString() } }));
  await says("2 threads are not in the plan yet.");
  // T3 hides a finished helper, so nobody could settle it. It is over, and the plan does not need it.
  const resolved = ["a", "b"].map(id => ({ id, title: "Helper " + id, state: "done", from: "boss", subagent: "mcp" }));
  await fleetOf({ page, scenario }, [resting, ...resolved], { [BOSS]: planFile([{ id: "x", title: "Something else", after: [] }]) });
  await page.locator(".kb-tools").getByRole("button", { name: "Map", exact: true }).click();
  await map.locator(".kb-map-card").first().waitFor();
  await settled();
  assert.equal(await map.getByText("not in the plan yet").count(), 0, "Finished helpers ask for an update");
  await show([{ id: "x", title: "First", thread: "a", after: [] }]);
  await map.locator(".kb-map-card").first().waitFor();
  await settled();
  assert.equal(await map.getByText("not in the plan yet").count(), 0);
  assert.deepEqual(await page.evaluate(() => [window.sent, window.commands]), [[], []]);
  await page.evaluate(key => { localStorage.removeItem(key); localStorage.removeItem("threadwall.view.v1"); sessionStorage.removeItem("fleet"); sessionStorage.removeItem("plans"); }, MARKS);
}

/** Themes reach the map's cards, lines and areas, and its words stay readable in each of Threadwall's own. */
export async function mapThemeTest({ page, scenario, settled, capture }) {
  const map = page.locator(".kb-map");
  const items = work.map((item, n) => ({ ...item, area: n % 2 ? "Maps" : "Shop" }));
  await fleetOf({ page, scenario }, crew, { [BOSS]: planFile(items) }, { "local:boss": { told: true, view: "areas" } });
  await page.locator(".kb-tools").getByRole("button", { name: "Map", exact: true }).click();
  await map.locator(".kb-area").first().waitFor();
  const probe = { version: 1, id: "map-probe", name: "Map probe", appearance: "light", colors: { canvas: "#f4f1ea", text: "#201a14", border: "#b8a994" },
    css: ":root[data-theme-id] { --radius: 0px !important; } .kb-map { letter-spacing: 1px; } .kb-map-card { background: rgb(1 1 1); } .kb-map-line { stroke: rgb(2 2 2); } .kb-area { background: rgb(3 3 3); }" };
  assert.ok(await page.evaluate(file => window.applyTheme(file, "light"), probe));
  for (const [selector, property, value] of [[".kb-map", "letterSpacing", "1px"], [".kb-map-card", "backgroundColor", "rgb(1, 1, 1)"],
    [".kb-map-line", "stroke", "rgb(2, 2, 2)"], [".kb-area", "backgroundColor", "rgb(3, 3, 3)"], [".kb-map-card", "borderTopLeftRadius", "0px"]]) {
    await page.waitForFunction(([target, name, wanted]) => getComputedStyle(document.querySelector(target))[name] === wanted, [selector, property, value])
      .catch(() => assert.fail(`The theme does not reach ${selector}: ${property} should be ${value}`));
  }
  const faint = [];
  for (const look of [null, ...themeIds.map(id => JSON.parse(readFileSync(themeFile(id), "utf8")))]) for (const mode of ["light", "dark"]) {
    assert.ok(await page.evaluate(([file, appearance]) => window.applyTheme(file, appearance), [look, mode]));
    await page.mouse.move(1, 1);
    await settled();
    const name = `${look?.name ?? "Stock"} ${mode}`;
    if (capture) await page.screenshot({ path: join(capture, `map-${name.replaceAll(" ", "-").toLowerCase()}.png`) });
    // Threads and steps without one differ in more than their border, and the words that say so are not cut off.
    const kinds = await map.locator(".kb-map-card").evaluateAll(cards => cards.map(node => ({ own: node.dataset.thread === "true",
      hollow: getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)", icon: !!node.querySelector("svg")?.getBoundingClientRect().width,
      cut: node.lastElementChild.scrollWidth > node.lastElementChild.clientWidth && node.lastElementChild.textContent })));
    assert.ok(kinds.some(kind => kind.own) && kinds.some(kind => !kind.own)
      && kinds.every(({ own, hollow, icon, cut }) => own === icon && own !== hollow && !cut), name + ": " + JSON.stringify(kinds));
    faint.push(...await page.evaluate(label => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
      const light = layers => {
        for (const layer of layers) { canvas.fillStyle = layer; canvas.fillRect(0, 0, 1, 1); }
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      return [".kb-map-name", ".kb-map-state", ".kb-map-note", ".kb-map-head", ".kb-area strong", ".kb-area span", ".kb-map-read p"].flatMap(selector =>
        [...document.querySelectorAll(selector)].flatMap(node => {
          const back = [];
          for (let at = node; at; at = at.parentElement) back.unshift(getComputedStyle(at).backgroundColor);
          const [low, high] = [light(back), light([...back, getComputedStyle(node).color])].sort((a, b) => a - b);
          const contrast = (high + .05) / (low + .05);
          return contrast < 4.5 ? [`${label}: ${selector} ${contrast.toFixed(2)}`] : [];
        }));
    }, name));
  }
  assert.deepEqual([...new Set(faint)], [], "Some words on the map are hard to read");

  // The Map button finds room beside the columns' controls, and the map's own row fits, in the widest type.
  const terminal = JSON.parse(readFileSync(themeFile("threadwall-terminal"), "utf8"));
  terminal.css += " [data-slot=button] { text-transform: uppercase; }";
  for (const columns of [false, true]) {
    if (columns) await page.locator(".kb-tools").getByRole("button", { name: "Columns", exact: true }).click();
    for (const look of [null, terminal]) for (const width of [1440, 1248, 1000, 760, 360]) {
      assert.ok(await page.evaluate(file => window.applyTheme(file, "dark"), look));
      await page.setViewportSize({ width, height: 780 });
      await settled();
      if (capture) await page.screenshot({ path: join(capture, `tools-${columns ? "columns" : "map"}-${look ? "terminal" : "stock"}-${width}.png`) });
      const at = await page.evaluate(() => {
        const row = document.querySelector(".kb-tools");
        const boxes = [...row.children].map(node => node.getBoundingClientRect());
        const middles = boxes.map(box => box.top + box.height / 2);
        return { fits: row.scrollWidth <= row.clientWidth + 1 && boxes.every(box => box.right <= innerWidth), one: Math.max(...middles) - Math.min(...middles) <= 1,
          project: document.querySelector(".kb-project")?.getBoundingClientRect().width ?? 999 };
      });
      assert.ok(at.fits && at.project >= 100 && (width < 1248 || at.one), `The controls do not fit at ${width} px: ` + JSON.stringify({ columns, themed: !!look, ...at }));
    }
  }
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.evaluate(() => window.applyTheme(null, "light"));
  await page.evaluate(key => { localStorage.removeItem(key); localStorage.removeItem("threadwall.view.v1"); sessionStorage.removeItem("fleet"); sessionStorage.removeItem("plans"); }, MARKS);
}
