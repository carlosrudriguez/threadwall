/**
 * Exercise the route plan an orchestrator keeps in its working folder.
 * Covers the file's name, what an agent may get wrong in it, and the
 * instructions the chip carries. Runs in Node's test runner.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageOfPlan, parsePlan, planPath, routePlanPayload } from "../src/plan.ts";

test("plan paths are safe on every system", () => {
  assert.equal(planPath("mcp:launch:a1"), ".threadwall/mcp-launch-a1.json");
  assert.equal(planPath("thread:x:command%3Amcp"), ".threadwall/thread-x-command-3Amcp.json");
  assert.doesNotMatch(planPath("../../etc/passwd"), /\.\.|etc\//);
});
test("reads a plan and skips what it cannot use", () => {
  const plan = parsePlan(JSON.stringify({ version: 1, items: [
    { id: "a", title: " Maps ", after: ["a", "nope"] }, { id: "a", title: "Again" }, { title: "No id" },
    { id: "b", title: "Beta", after: ["a"], minutes: -5, area: "Release", thread: "t1" }] }));
  assert.deepEqual(plan.items, [{ id: "a", title: "Maps", after: [] },
    { id: "b", title: "Beta", thread: "t1", area: "Release", after: ["a"] }]);
  assert.equal(plan.ignored, 5);
});
test("refuses what is not a plan", () => {
  for (const text of ["", "{", "[]", "null", '{"version":2,"items":[]}', '{"version":1}']) assert.equal(parsePlan(text), null);
});
test("limits what a plan can hold", () => {
  const items = Array.from({ length: 1005 }, (_, i) => ({ id: `t${i}`, title: "x".repeat(200), area: "y".repeat(50) }));
  const plan = parsePlan(JSON.stringify({ version: 1, items }));
  assert.deepEqual([plan.items.length, plan.ignored], [1000, 5]);
  assert.deepEqual([plan.items[0].title.length, plan.items[0].area.length, plan.items[0].after], [160, 40, []]);
});
test("survives values of the wrong type and links listed twice", () => {
  const plan = parsePlan(JSON.stringify({ version: 1, items: [null, 7, "a", { id: 3, title: "Number" },
    { id: "a", title: "A", after: "b", thread: 4, area: null }, { id: "b", title: "B", after: ["a", "a", null], minutes: 20 }] }));
  // A link on its own is a list of one. Lost, it would make blocked work look ready.
  assert.deepEqual(plan.items, [{ id: "a", title: "A", after: ["b"] }, { id: "b", title: "B", after: ["a"], minutes: 20 }]);
  assert.equal(plan.ignored, 5);
  const odd = after => { const { items, ignored } = parsePlan(JSON.stringify({ version: 1, items: [{ id: "a", title: "A" }, { id: "b", title: "B", after }] })); return [items[1].after, ignored]; };
  assert.deepEqual([undefined, null, "", "a", "a, c", 7, { id: "a" }].map(odd), [[[], 0], [[], 0], [[], 0], [["a"], 0], [[], 1], [[], 1], [[], 1]]);
});
test("keeps a done mark only when it is exactly true", () => {
  const plan = parsePlan(JSON.stringify({ version: 1, items: [{ id: "a", title: "A", done: true }, { id: "b", title: "B", done: "yes" },
    { id: "c", title: "C", done: false }] }));
  assert.deepEqual(plan.items, [{ id: "a", title: "A", done: true, after: [] }, { id: "b", title: "B", after: [] }, { id: "c", title: "C", after: [] }]);
});
test("reads when the plan was updated, and nothing that could not be true", () => {
  const now = Date.parse("2027-01-01T21:00:00Z");
  const at = updated => parsePlan(JSON.stringify({ version: 1, updated, items: [] }), now).updated;
  assert.deepEqual(["2027-01-01T18:14:00Z", "2027-01-01T13:14:00-05:00"].map(at), Array(2).fill(Date.parse("2027-01-01T18:14:00Z")));
  // Without a zone it could be hours out, and a time to come was never looked up.
  for (const value of [undefined, null, 7, "", "today", "2027-01-01", "2027-01-01T18:14:00", "2027-13-40T18:14:00Z", "2027-01-01T21:20:00Z"]) assert.equal(at(value), undefined);
  assert.equal(at("2027-01-01T21:05:00Z"), now + 300000);
});
test("a plan is behind once its orchestrator finishes well after the last update", () => {
  const [updated, minute] = [Date.parse("2027-01-01T18:14:00Z"), 60000];
  assert.equal(ageOfPlan({ items: [], ignored: 0, updated }, updated + 152 * minute), "behind");
  for (const finished of [undefined, updated - minute, updated + 30 * minute]) assert.equal(ageOfPlan({ items: [], ignored: 0, updated }, finished), null);
  assert.deepEqual([ageOfPlan({ items: [], ignored: 0 }, updated), ageOfPlan({ items: [], ignored: 0 }, undefined)], ["undated", null]);
});
test("asks for the plan before the first thread, and for done only without a thread of its own", () => {
  const { purpose, rules } = routePlanPayload(planPath("a"));
  assert.match(purpose, /even if most of them start later/);
  assert.match(rules[1], /^Write the file before you start the first thread/);
  assert.match(rules[4], /before you ask the user to decide.*updated to the current UTC time/);
  assert.match(rules[5], /no thread of its own.*set done to true as soon as it is finished, even while that thread goes on.*Record no other progress/);
});
test("the chip's own example is a plan Threadwall can read", () => {
  const { file, rules, example } = routePlanPayload(planPath("mcp:launch:a1"));
  assert.equal(file, ".threadwall/mcp-launch-a1.json");
  assert.equal(rules.length, 6);
  const plan = parsePlan(JSON.stringify(example));
  assert.deepEqual([plan.items[0].title, plan.updated], ["Beta build", Date.parse("2027-01-01T09:30:00Z")]);
});
