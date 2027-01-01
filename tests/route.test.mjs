/**
 * Exercise the route map's own decisions: what counts as finished, the critical route, and where cards and lines go.
 * Uses small plans written here and a fixed 200-thread project. Runs in Node's test runner.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { advice, buildRoute, joinWork, nameAreas, usesAreas } from "../src/routeGraph.ts";
import { CARD, layoutMap } from "../src/mapLayout.ts";

const w = (id, after = [], state = "todo", more = {}) => ({ id, title: id, after, state, ...more });
const states = (items, live) => Object.fromEntries(joinWork(items, id => live[id] ?? "missing").map(item => [item.id, item.state]));

test("a thread of its own decides its item, whatever the plan says", () => {
  const items = [w("a", [], "", { thread: "t1", done: true }), w("b", ["a"], "", { thread: "t2" }), w("c", ["b"]), w("d", [], "", { thread: "gone" })];
  assert.deepEqual(states(items, { t1: "working", t2: "settled" }), { a: "working", b: "settled", c: "todo", d: "missing" });
});
test("done finishes decisions and items that share a thread", () => {
  const items = [w("picture", [], "", { thread: "t", done: true }), w("approval", ["picture"], "", { done: true }),
    w("tests", ["approval"], "", { thread: "t" }), w("release", ["tests"], "", { thread: "t" }), w("choice")];
  // The shared thread is at work on what can go ahead, not on what still waits.
  assert.deepEqual(states(items, { t: "working" }), { picture: "settled", approval: "settled", tests: "working", release: "todo", choice: "todo" });
  assert.deepEqual(Object.values(states(items, { t: "settled" })), ["settled", "settled", "settled", "settled", "todo"]);
  assert.equal(states(items, {}).tests, "missing");
});
test("the route is the longest unfinished chain", () => {
  const g = buildRoute([w("a", [], "settled"), w("b", ["a"], "working"), w("c", ["b"]), w("d", ["c"]), w("x", [], "review"), w("e", ["d", "x"])]);
  assert.deepEqual(g.route, ["b", "c", "d", "e"]);
  assert.equal(g.open.get("b").step, 0);
  assert.deepEqual(g.open.get("x").holds, ["e"]);
  assert.deepEqual(advice(g).waiting, ["x"]);
});
test("draws no link that another already implies, but still counts it", () => {
  const e = buildRoute([w("a"), w("b", ["a"]), w("c", ["a", "b"])]).open.get("c");
  assert.deepEqual([e.links, e.waits, [...e.before].sort()], [["b"], ["a", "b"], ["a", "b"]]);
});
test("a missing thread is never finished or ready", () => {
  const g = buildRoute([w("a", [], "missing"), w("b", ["a"])]);
  assert.deepEqual([g.open.get("a").ready, g.open.get("b").waits], [false, ["a"]]);
});
test("says what can start now and what started early", () => {
  const g = buildRoute([w("a"), w("b", ["a"], "working"), w("c", ["a"], "review"), w("alone")]);
  assert.deepEqual([advice(g).ready, advice(g).waiting], [["a", "alone"], ["c"]]);
  assert.deepEqual([...g.open.values()].filter(n => n.early).map(n => n.id), ["b", "c"]);
  assert.deepEqual(g.loose, ["alone"]);
});
test("what waits for the user starts with requests, then with what holds up the most", () => {
  const g = buildRoute([w("read", [], "review"), w("held", [], "review"), w("next", ["held"]), w("asks", [], "review"), w("away", [], "unknown")]);
  assert.deepEqual(advice(g).waiting, ["held", "read", "asks"]);
  // What is snoozed is put aside, whether it has run or not.
  assert.deepEqual(advice(buildRoute([w("now"), w("later")]), id => id === "later" ? "apart" : "").ready, ["now"]);
  assert.deepEqual(advice(g, id => id === "asks" ? "asks" : id === "read" ? "apart" : "").waiting, ["asks", "held"]);
});
test("a thread put back in To do is not waiting for the user, not new work, and still holds up the rest", () => {
  const items = [{ id: "inventory", title: "I", thread: "t", after: [] }, { id: "readme", title: "R", after: ["inventory"] }, { id: "other", title: "O", thread: "u", after: [] },
    { id: "part", title: "P", thread: "s", after: [] }, { id: "next", title: "N", thread: "s", after: ["part"] }, { id: "set", title: "S", thread: "v", after: [] }];
  const g = buildRoute(joinWork(items, name => name === "u" ? "review" : name === "v" ? "settled" : "todo", name => name !== "u"));
  const { ready, waiting, parked } = advice(g);
  assert.deepEqual([ready, waiting, parked], [[], ["other"], ["inventory", "part"]]);
  // Only the part of a shared thread whose turn it is was put aside. Settled work is over wherever its card lies.
  assert.deepEqual([...g.open.values()].map(({ id, ready, moved }) => [id, ready, !!moved]),
    [["inventory", false, true], ["other", false, false], ["part", false, true], ["readme", false, false], ["next", false, false]].toSorted((a, b) => [...g.open.keys()].indexOf(a[0]) - [...g.open.keys()].indexOf(b[0])));
  assert.deepEqual([g.settled.map(item => item.id), g.open.get("readme").waits], [["set"], ["inventory"]]);
  assert.deepEqual(advice(g, id => id === "part" ? "apart" : "").parked, ["inventory"]);
});
test("a thread that never ran has not started early when the user puts it in Review", () => {
  const items = [{ id: "a", title: "A", thread: "t", after: [] }, { id: "b", title: "B", thread: "u", after: ["a"] }];
  const b = moved => buildRoute(joinWork(items, name => name === "t" ? "working" : "review", name => moved && name === "u")).open.get("b");
  assert.deepEqual([b(false).early, b(true).early, b(true).moved], [true, false, true]);
  assert.deepEqual(advice(buildRoute([b(true)])), { ready: [], waiting: ["b"], parked: [] });
});
test("nothing has started early when nobody knows about the one before", () => {
  const early = state => buildRoute([w("a", [], state), w("b", ["a"], "working")]).open.get("b").early;
  assert.deepEqual(["todo", "working", "unknown", "missing"].map(early), [true, true, false, false]);
});
test("minutes settle a tie only when all are known", () => {
  const two = m => [w("a", [], "todo", { minutes: 5 }), w("b", ["a"], "todo", { minutes: 5 }), w("c", [], "todo", { minutes: 9 }), w("d", ["c"], "todo", m)];
  assert.deepEqual([buildRoute(two({ minutes: 9 })).route, buildRoute(two({ minutes: 9 })).ties], [["c", "d"], 1]);
  assert.equal(buildRoute(two({})).ties, 2);
});
test("a tie goes to the chain that is already moving, then to the one that holds up more", () => {
  assert.deepEqual(buildRoute([w("a"), w("b", ["a"]), w("c", [], "review"), w("d", ["c"]), w("e", [], "working"), w("f", ["e"])]).route, ["e", "f"]);
  assert.deepEqual(buildRoute([w("a"), w("b", ["a"]), w("c"), w("d", ["c"]), w("e", ["c"])]).route, ["c", "d"]);
});
test("a loop is reported and everything else survives", () => {
  const g = buildRoute([w("a", ["c"]), w("b", ["a"]), w("c", ["b"]), w("d")]);
  assert.deepEqual([...g.loop].sort(), ["a", "b", "c"]);
  assert.deepEqual([g.route, g.open.size], [[], 4]);
  assert.ok(layoutMap(g).cards.length);
});
test("areas start above sixty unfinished threads, unless chosen", () => {
  const many = n => buildRoute(Array.from({ length: n }, (_, i) => w("t" + i, [], "todo", { area: i % 2 ? "Maps" : "Sync" })));
  assert.deepEqual([usesAreas(many(60)), usesAreas(many(61)), usesAreas(many(61), "all"), usesAreas(many(10), "areas")], [false, true, false, true]);
  assert.equal(usesAreas(buildRoute(Array.from({ length: 90 }, (_, i) => w("t" + i)))), false);
  assert.equal(usesAreas(buildRoute([w("a"), w("b")]), "areas"), false);
});

/** Ten areas of twenty threads. Each starts from its own chain, and some wait for another area. Always the same. */
const AREAS = ["Maps", "Sync", "Routes", "Search", "Offline", "Sharing", "Payments", "Alerts", "Design", "Release"];
export const project = (finished = 0) => Array.from({ length: 200 }, (_, i) => {
  const [area, n] = [Math.floor(i / 20), i % 20];
  const after = [...(n > 2 ? [i - 1 - (i * 7) % 3] : []), ...(n > 9 && n % 4 === 1 ? [i - 6] : []),
    ...(area && n % 6 === 4 ? [(area - 1) * 20 + (i * 5) % 20] : [])];
  const state = i % 20 < finished ? "settled" : i % 20 === finished ? "working" : i % 20 === finished + 1 ? "review" : "todo";
  return w("t" + i, [...new Set(after)].map(id => "t" + id), state, { area: AREAS[area], title: `${AREAS[area]} ${n}` });
});
const clash = (a, b) => a.x < b.x + CARD.width && b.x < a.x + CARD.width && a.y < b.y + CARD.height && b.y < a.y + CARD.height;

/** Nothing on top of anything else, the route in one straight line, and every connected thread exactly once. */
function sound(graph, layout) {
  layout.cards.forEach((a, i) => layout.cards.slice(i + 1).forEach(b => assert.ok(!clash(a, b), `${a.key} covers ${b.key}`)));
  for (const { lane } of layout.lines) if (lane) {
    assert.ok(!layout.cards.some(c => c.x === lane.x && lane.y > c.y - 1 && lane.y < c.y + CARD.height + 1), "A line runs through a card");
  }
  assert.ok(new Set(layout.cards.filter(c => c.critical).map(c => c.y)).size <= 1);
  assert.ok(layout.cards.every(c => c.x + CARD.width <= layout.width && c.y + CARD.height <= layout.height));
}
test("200 threads are laid out cleanly, the same way each time, and quickly", () => {
  for (const finished of [0, 3, 12]) {
    const graph = buildRoute(project(finished));
    const started = performance.now();
    const layout = layoutMap(graph);
    assert.ok(performance.now() - started < 100, `Took ${Math.round(performance.now() - started)} ms`);
    sound(graph, layout);
    const ids = layout.cards.flatMap(c => c.ids);
    assert.deepEqual(ids.sort(), [...graph.open.keys()].filter(id => !graph.loose.includes(id)).sort());
    assert.deepEqual(layoutMap(buildRoute(project(finished))), layout);
  }
});
test("an area shows its own threads, what they wait for and the route", () => {
  const graph = buildRoute(project(3));
  for (const area of AREAS) {
    const layout = layoutMap(graph, area);
    sound(graph, layout);
    const ids = new Set(layout.cards.flatMap(c => c.ids));
    assert.ok([...graph.open.values()].every(n => n.area !== area || graph.loose.includes(n.id) || ids.has(n.id) && n.links.every(id => ids.has(id))));
    assert.ok(graph.route.every(id => ids.has(id)));
    assert.ok(layout.cards.every(c => c.guest === (!c.critical && c.ids.every(id => graph.open.get(id).area !== area))));
  }
});
test("one long chain, no connections, and nothing at all", () => {
  const chain = buildRoute(Array.from({ length: 200 }, (_, i) => w("t" + i, i ? ["t" + (i - 1)] : [])));
  assert.deepEqual([layoutMap(chain).cards.length, layoutMap(chain).steps, chain.route.length], [200, 200, 200]);
  sound(chain, layoutMap(chain));
  const apart = buildRoute(Array.from({ length: 200 }, (_, i) => w("t" + i)));
  assert.deepEqual([layoutMap(apart).cards, apart.loose.length, apart.route], [[], 200, []]);
  assert.deepEqual(layoutMap(buildRoute([])).cards, []);
});
test("three or more alike become one stack", () => {
  const layout = layoutMap(buildRoute([w("a"), w("b", ["a"]), w("c", ["b"]), ...["x", "y", "z"].map(id => w(id, ["a"]))]));
  assert.deepEqual(layout.cards.find(c => c.ids.includes("x")).ids, ["x", "y", "z"]);
  // A stack holds threads or steps without one, never both, as it looks like one of them.
  const mixed = layoutMap(buildRoute([w("a"), w("b", ["a"]), w("c", ["b"]), ...["x", "y", "z", "s"].map(id => w(id, ["a"], "todo", id === "s" ? {} : { thread: id }))]));
  assert.deepEqual(mixed.cards.find(c => c.ids.includes("x")).ids, ["x", "y", "z"]);
});
test("a stack never mixes threads whose words differ", () => {
  const plan = buildRoute([w("a"), w("b", ["a"]), w("c", ["b"]), ...["x", "y", "z", "q"].map(id => w(id, ["a"], "review", { thread: id }))]);
  const held = look => layoutMap(plan, undefined, look).cards.map(card => card.ids).filter(ids => /[xyzq]/.test(ids[0])).toSorted();
  assert.deepEqual(held(() => ""), [["x", "y", "z", "q"]]);
  assert.deepEqual(held(id => id === "y" ? "Needs approval" : ""), [["x", "z", "q"], ["y"]]);
});
test("a plan where everything waits for everything before it stays quick", () => {
  const dense = Array.from({ length: 500 }, (_, i) => w("t" + i, Array.from({ length: i }, (_, j) => "t" + j)));
  const started = performance.now();
  const { open, route } = buildRoute(dense);
  assert.ok(performance.now() - started < 400, `Took ${Math.round(performance.now() - started)} ms`);
  assert.deepEqual([route.length, open.get("t499").links, open.get("t499").waits.length], [500, ["t498"], 499]);
});
test("the largest plan Threadwall reads still opens", () => {
  const big = Array.from({ length: 1000 }, (_, i) => w("t" + i, i > 9 ? ["t" + (i - 1 - (i * 7) % 9), "t" + (i * 13) % (i - 5)] : []));
  const started = performance.now();
  sound(null, layoutMap(buildRoute(big)));
  assert.ok(performance.now() - started < 3000, `Took ${Math.round(performance.now() - started)} ms`);
});

test("items without an area share one, once the plan has areas to choose between", () => {
  const areas = list => nameAreas(list.map((area, n) => w("i" + n, [], "", area ? { area } : {}))).map(item => item.area);
  assert.deepEqual(areas(["Maps", "", "Shop"]), ["Maps", "Other", "Shop"]);
  assert.deepEqual(areas(["Maps", ""]), ["Maps", undefined]);
  assert.deepEqual(areas(["", ""]), [undefined, undefined]);
});
test("areas keep the plan's order while their work is finished, and the shared one comes last", () => {
  const work = settled => nameAreas([w("x"), w("a", [], settled, { area: "Maps" }), w("b", [], "todo", { area: "Shop" }), w("c", [], "todo", { area: "Maps" })]);
  for (const state of ["todo", "settled"]) assert.deepEqual(buildRoute(work(state)).areas, ["Maps", "Shop", "Other"]);
});
