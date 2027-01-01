/**
 * Exercise local Threadwall decisions with synthetic thread snapshots.
 * Runs in Node's test runner with native TypeScript stripping.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordBuild, sourceDigest, verify } from "../scripts/verify.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accept, ahead, arrange, column, dayBefore, decode, defaults, duration, effectiveProject, markerAfter, matches, moveLabel, nextReview, outstanding, enqueue, follow, followUnread, land, limitReset, move, moveFor, resetText, sameGroup, section, sleepers, suggestProject,
} from "../src/model.ts";

const a = { id: "m1:1", title: "Design", projectId: "m1:A", project: "Cafe", status: "Read", lane: "done", updated: 1,
  settled: true, settles: true, reopens: "review" };
const b = { ...a, id: "m2:1", projectId: "m2:A", title: "Build", updated: 2, branch: "fix/colour" };
const c = { ...a, id: "m1:2", title: "Publish", updated: 3, lane: "review", settled: false, urgent: true };
const d = { ...b, id: "m2:2", lane: "running", settled: false, settles: false, updated: 4 };
/** The same thread, finished and read but not settled. */
const open = card => ({ ...card, lane: "review", settled: false });
const cards = [a,b,c,d];
test("filter on scoped ids and match words across fields", () => {
  assert.deepEqual(arrange(cards, { ...defaults, project: a.projectId }).done, [a]);
  assert.deepEqual(arrange(cards, defaults, "  COLOUR   cafe ").done, [b]);
  const shown = { ...a, keywords: "Studio Mac Approval" };
  assert.deepEqual(arrange([shown, b], defaults, "mac approval").done, [shown]);
});
test("sorts without mutating input", () => {
  assert.deepEqual(arrange(cards, defaults).done, [b,a]);
  assert.deepEqual(arrange(cards, { ...defaults, sort: "oldest" }).done, [a,b]);
  assert.deepEqual(arrange(cards, { ...defaults, sort: "title" }).done, [b,a]);
  assert.equal(cards[0], a);
});
test("move persists, expires with new activity and does not change other machines", () => {
  const card = open(a);
  const view = decode(JSON.stringify(move([card, b, c, d], defaults, a.id, "todo")));
  assert.equal(column(card, view), "todo");
  assert.equal(column(open(b), view), "review");
  assert.equal(column({ ...card, updated: 2 }, view), "review");
  assert.equal(column({ ...card, urgent: true }, view), "review");
  assert.equal(JSON.stringify(view).includes("Design"), false);
});
test("the board alone cannot conceal running work or decisions, fake a run, settle or un-settle", () => {
  for (const card of [c,d]) assert.equal(move(cards, defaults, card.id, "todo"), defaults);
  assert.equal(move([open(a)], defaults, a.id, "running"), defaults);
  assert.equal(move([open(a)], defaults, a.id, "done"), defaults);
  for (const lane of ["todo", "review"]) assert.equal(move(cards, defaults, a.id, lane), defaults);
});
test("reordering keeps filtered-out threads and permits a reset", () => {
  const rows = [open(a), open(b)];
  const ranked = move(rows, defaults, a.id, "review", b.id);
  assert.deepEqual(arrange(rows, ranked).review, rows);
  const view = move(rows, { ...ranked, project: a.projectId }, a.id, "todo");
  assert.deepEqual(arrange(rows, { ...view, project: "" }).review, [rows[1]]);
  assert.ok(view.order.includes(b.id));
  assert.deepEqual(arrange(rows, defaults).review, [rows[1], rows[0]]);
  assert.equal(move(rows, view, "gone", "review"), view);
});
test("invalid or unavailable state falls back safely", () => {
  for (const data of [null, "null", "{", '{"sort":"constructor","order":2,"placements":{"x":null}}']) {
    assert.deepEqual(decode(data), defaults);
  }
});
test("marking unread returns a placed card once, and only when it is unread", () => {
  const rows = [open(a), b];
  const view = move(rows, defaults, a.id, "todo");
  const marked = new Set([a.id]);
  assert.equal(followUnread(rows, view.placements, marked), view.placements);
  assert.ok(marked.has(a.id));
  const unread = [{ ...rows[0], unread: true }, b];
  assert.equal(followUnread(unread, view.placements, new Set([b.id])), view.placements);
  assert.deepEqual(followUnread(unread, view.placements, marked), {});
  assert.equal(marked.size, 0);
  assert.equal(followUnread(unread, view.placements, marked), view.placements);
});
test("marking a settled thread unread returns it until it is read or settled again", () => {
  const settled = { ...a, unread: true };
  const from = placements => decode(JSON.stringify({ placements: followUnread([settled, b], placements, new Set([a.id])) }));
  for (const view of [from({}), from(move([open(a)], defaults, a.id, "todo").placements)]) {
    assert.equal(column(settled, view), "review");
    assert.equal(column({ ...settled, unread: false }, view), "done");
    assert.equal(column({ ...settled, updated: 2 }, view), "done");
  }
  const peer = { ...open(b), unread: true };
  const reordered = move([settled, peer], { ...defaults, ...from({}) }, a.id, "review", peer.id);
  assert.equal(reordered.sort, "manual");
  assert.equal(column(settled, reordered), "review");
  assert.equal(column({ ...settled, unread: false }, reordered), "done");
});
test("new approvals stay above a long manual queue", () => {
  const queue = Array.from({length:60}, (_,i) => ({...open(b), id:String(i)}));
  const view = move(queue, defaults, "0", "review");
  assert.equal(arrange([...queue, c], view).review[0], c);
});

test("a missing project becomes All before history or handoff filtering", () => {
  const keys = new Set(["here:A", "there:A"]);
  assert.equal(effectiveProject(keys, "gone:A"), "");
  assert.equal(effectiveProject(keys, "here:A"), "here:A");
});

test("a new thread is offered the project where work last began", () => {
  const projects = ["m1:Z", "m1:A", "m2:A"].map(id => ({ id }));
  assert.equal(suggestProject([], []), undefined);
  assert.equal(suggestProject([], projects), projects[0]);
  // Updates during a run change `updated` all the time, and must not move the suggestion.
  const early = { ...a, begun: 5, updated: 99 };
  const late = { ...b, begun: 9, updated: 10 };
  assert.equal(suggestProject([late, early], projects), projects[2]);
  // Work in a project that takes no new threads, such as an archived one, does not count.
  assert.equal(suggestProject([late, early], projects.slice(0, 2)), projects[1]);
});

test("new decisions and changed results precede ranked peers of equal priority", () => {
  for (const urgent of [true, false]) {
    const queue = Array.from({ length: 57 }, (_, i) => ({ ...c, urgent, unread: true, id: String(i), updated: i }));
    const ranked = move(queue, defaults, "56", "review");
    const fresh = { ...c, urgent, unread: true, id: "fresh", updated: 100 };
    assert.equal(arrange([...queue, fresh], ranked).review[0], fresh);
    const changed = queue.map(item => item.id === "56" ? { ...item, updated: 120 } : item);
    assert.equal(arrange(changed, ranked).review[0].id, "56");
    const result = { ...open(a), updated: 130, urgent, unread: true };
    const mixed = move([...queue, a, b], ranked, a.id, "done", b.id);
    assert.equal(arrange([...queue, result, b], mixed).review[0], result);
  }
});

test("visits and translations preserve placement, new activity and reminders override it", () => {
  const unread = { ...open(a), status: "Completed", unread: true, activity: "run1" };
  const view = move([unread], defaults, unread.id, "todo");
  const read = { ...unread, unread: false, status: "Hecho" };
  assert.equal(column(read, view), "todo");
  assert.equal(column({ ...read, activity: "run2" }, view), "review");
  assert.equal(column({ ...unread, wokeAt: "2026-12-21" }, view), "review");
  const draft = { id: "draft:123", title: "Later", projectId: "m1:A", project: "Cafe", status: "Draft", lane: "todo", updated: 1 };
  const placed = move([draft], defaults, draft.id, "review");
  assert.deepEqual([column(draft, placed), column({ ...draft, updated: 8 }, placed)], ["review", "todo"]);
});

test("missing rows and other projects retain their slots through filtered moves", () => {
  const items = ["A","B","C","D"].map((id,i) => ({ ...a, id, projectId: i < 2 ? "one" : "two", updated: 5-i }));
  let view = move(items, defaults, "D", "done", "C");
  const order = v => arrange(items, { ...v, project: "" }).done.map(x => x.id).join("");
  assert.equal(order(view), "ABDC");
  assert.equal(order(move(items.slice(0,3), view, "B", "done", "A")), "BADC");
  assert.equal(order(move(items, { ...view, project: "one", sort: "recent" }, "B", "done", "A")), "BADC");
  assert.equal(order(move(items, view, "B", "done", "A", "design")), "BADC");
});

test("reordering cannot cross priority groups or report no-op changes", () => {
  const other = open(a);
  const rows = [c, other];
  assert.equal(move(rows, defaults, other.id, "review", c.id), defaults);
  assert.equal(move(rows, defaults, c.id, "review"), defaults);
  assert.equal(move(rows, defaults, other.id, "review"), defaults);
});

const ran = { ...open(a), activity: "r1/completed/1/" };
/** Settles or un-settles as T3 does: the record changes at once, and its date with the server's answer. */
const shut = (card, updated) => ({ ...card, lane: "done", settled: true, reopens: "review", updated });

test("in Review requests come first, then unread results, then read ones", () => {
  const read = { ...ran, updated: 9, pinned: true };
  const unread = { ...open(b), unread: true };
  const urgent = { ...c, updated: 0 };
  assert.deepEqual(arrange([read, unread, urgent], defaults).review, [urgent, unread, read]);
  const other = { ...ran, id: "other", updated: 1 };
  const ranked = move([read, unread, other], defaults, other.id, "review", read.id);
  assert.deepEqual(arrange([read, { ...unread, updated: 10 }, other], ranked).review.map(x => x.id), [b.id, other.id, read.id]);
});

test("only T3 fills and empties Settled, and only where it would", () => {
  assert.equal(moveFor(ran, "review", "done"), "settle");
  assert.equal(moveFor(ran, "todo", "done"), "settle");
  assert.equal(moveFor(ran, "review", "todo"), "board");
  assert.equal(moveFor(a, "done", "done"), "board");
  for (const lane of ["todo", "review"]) assert.equal(moveFor(a, "done", lane), "unsettle");
  assert.equal(moveFor(a, "done", "running"), null);
  const urgent = { ...a, reopens: "urgent" };
  assert.deepEqual([moveFor(urgent, "done", "todo"), moveFor(urgent, "done", "review")], [null, "unsettle"]);
  // Work, connections that may only look, drafts, and results T3 settled before anyone saw them.
  assert.equal(moveFor(d, "running", "done"), null);
  assert.equal(moveFor({ ...ran, settles: false }, "review", "done"), null);
  assert.equal(moveFor({ ...a, settles: false }, "done", "review"), null);
  assert.equal(moveFor({ ...ran, id: "draft:1", lane: "todo", settles: undefined }, "todo", "done"), null);
  for (const lane of ["todo", "done"]) assert.equal(moveFor({ ...ran, settled: true, unread: true }, "review", lane), null);
});

test("a card shows its move at once, and T3's answer neither moves it again nor finds anything saved", () => {
  const leave = { id: a.id, target: "todo", move: "unsettle", slot: {} };
  const rest = shut(ran, 5);
  const pending = land(rest, "unsettle");
  const view = follow([pending], defaults, leave);
  assert.equal(column(pending, view), "todo");
  assert.equal(column({ ...ran, updated: 6 }, view), "todo");
  // Refused, the step goes and the view was never touched.
  assert.deepEqual(defaults.placements, {});
  assert.equal(column(rest, defaults), "done");
  assert.equal(column(land({ ...c, wokeAt: "2026-12-21" }, "settle"), defaults), "done");
  assert.equal(column(land({ ...rest, reopens: "urgent" }, "unsettle"), defaults), "review");
});

test("a move on its way ends as soon as T3's record says anything about settling", () => {
  const before = { ...ran, settling: "//" };
  const settled = { ...shut(ran, 1), settling: "settled/5/" };
  const reopened = { ...ran, settling: "active//6" };
  const settle = { id: ran.id, target: "done", move: "settle", settling: before.settling };
  const leave = { id: ran.id, target: "todo", move: "unsettle", settling: settled.settling };
  assert.equal(ahead(before, [settle]).lane, "done");
  assert.equal(ahead({ ...before, title: "Renamed", updated: 9 }, [settle]).lane, "done");
  assert.equal(ahead({ ...before, id: "other" }, [settle]).lane, "review");
  // Un-settled from T3's own menu, or from the board, while the settle has no answer yet.
  assert.equal(ahead(reopened, [settle]), reopened);
  assert.equal(ahead(settled, [settle, leave]).lane, "review");
  assert.equal(ahead(reopened, [settle, leave]), reopened);
  assert.equal(column(reopened, follow([reopened], follow([reopened], defaults, settle), leave)), "todo");
  assert.equal(ahead(settled, [{ ...leave, settling: "settled/4/" }]), settled);
});

test("work and requests that overtake a settle show at once, and an un-settle needs no such check", () => {
  const settle = { id: ran.id, target: "done", move: "settle", settling: "//" };
  // T3 takes its early change back, so the dates are what they were when the move began.
  for (const state of [{ lane: "running" }, { lane: "review", urgent: true, asks: "approval" }]) {
    const card = { ...ran, settling: "//", settles: undefined, ...state };
    assert.equal(ahead(card, [settle]), card);
    assert.equal(column(card, follow([card], defaults, { ...settle, slot: {} })), state.lane);
  }
  const cutOff = { ...shut(ran, 1), settling: "settled/5/", settles: false };
  const leave = { id: ran.id, target: "todo", move: "unsettle", settling: "settled/5/" };
  assert.equal(ahead(cutOff, [leave]).lane, "review");
});

test("the latest move of a card is the one that shows and is saved", () => {
  const reopened = { ...ran, settling: "active//6" };
  const other = { ...ran, id: "x", updated: 9 };
  const step = (move, target, settling, slot) => ({ id: ran.id, target, move, settling, ...(slot ? { slot } : {}) });
  const toTodo = step("unsettle", "todo", "settled/5/");
  const shown = steps => column(reopened, steps.reduce((view, item) => follow([reopened, other], view, item), defaults));
  // A board move redirects the un-settle that brought the card out, so a refusal still takes both back.
  const [redirected, ...rest] = enqueue([toTodo], reopened, step("board", "review", "active//6"));
  assert.deepEqual([redirected, rest], [step("unsettle", "review", "settled/5/"), []]);
  assert.deepEqual([shown([toTodo]), shown([redirected])], ["todo", "review"]);
  assert.deepEqual(accept([reopened], defaults, redirected).placements, {});
  const top = enqueue([redirected], reopened, step("board", "review", "active//6", { before: "x" }))[0];
  assert.deepEqual(arrange([reopened, other], accept([reopened, other], defaults, top)).review, [reopened, other]);
  // Without one, or once T3's own menu has brought the card back, a board move has nothing to wait for.
  assert.equal(enqueue([], reopened, step("board", "todo")), null);
  assert.equal(enqueue([step("settle", "done", "//")], reopened, step("board", "todo")), null);
  // Settled again before the un-settle is answered: the card stays there, and Undo returns it to To do.
  const again = step("settle", "done", "active//6");
  assert.deepEqual(enqueue([toTodo], reopened, again), [toTodo, again]);
  assert.deepEqual(enqueue([toTodo, again], reopened, step("unsettle", "review", "settled/7/")), [again, step("unsettle", "review", "settled/7/")]);
  const settled = { ...shut(ran, 7), settling: "settled/7/" };
  const kept = accept([settled], defaults, toTodo);
  assert.equal(accept([land(reopened, "settle")], defaults, toTodo).placements[ran.id].lane, "todo");
  assert.deepEqual([column(settled, kept), column({ ...ran, updated: 8 }, kept), kept.sort], ["done", "todo", "recent"]);
  // Nothing is saved for a thread that is gone, at work, or back out of Settled before T3 agreed to settle it.
  const placed = step("settle", "done", "//", {});
  assert.equal(accept([], defaults, toTodo), defaults);
  assert.equal(accept([{ ...ran, lane: "running", settles: undefined }], defaults, toTodo), defaults);
  assert.equal(accept([reopened], defaults, placed), defaults);
});

test("in manual order Settled takes new arrivals on top and keeps a chosen place", () => {
  const rows = ["A", "B", "C"].map((id, i) => ({ ...a, id, activity: "r" + id, updated: 9 - i }));
  const names = (cards, view) => arrange(cards, view).done.map(card => card.id).join("");
  const view = move(rows, defaults, "C", "done", "A");
  assert.equal(names(rows, view), "CAB");
  assert.equal(names(rows, { ...defaults, sort: "manual", order: ["C", "A", "B"] }), "ABC");
  const [late, old] = [["late", 10], ["old", 1]].map(([id, arrived]) => ({ ...a, id, activity: "r9", arrived }));
  assert.equal(names([...rows, old, late], view), "lateCABold");
  // An urgent thread dropped between two others stays there once T3's own record shows it.
  const plan = { ...ran, id: "P", urgent: true, asks: "waiting", wokeAt: "2026-12-21" };
  const drop = { id: "P", target: "done", move: "settle", slot: { before: "A" } };
  const placed = follow([...rows, land(plan, "settle")], view, drop);
  assert.equal(names([...rows, { ...shut(ran, 20), id: "P" }], placed), "CPAB");
});

test("a chosen place in Review ends with the next run", () => {
  const rows = [ran, { ...ran, id: "x", updated: 5 }, { ...ran, id: "y", updated: 4 }];
  const view = move(rows, defaults, ran.id, "review", "x");
  const names = cards => arrange(cards, view).review.map(card => card.id);
  assert.deepEqual(names(rows), [ran.id, "x", "y"]);
  assert.deepEqual(names([{ ...ran, updated: 3 }, ...rows.slice(1)]), [ran.id, "x", "y"]);
  assert.deepEqual(names([{ ...ran, updated: 3, activity: "r2/completed/3/" }, ...rows.slice(1)]), ["x", "y", ran.id]);
});

test("settling keeps the earlier place for Undo until something new happens", () => {
  const placed = move([ran], defaults, ran.id, "todo");
  const view = follow([land(ran, "settle")], placed, { id: ran.id, target: "done", move: "settle" });
  assert.equal(view, placed);
  assert.equal(column(shut(ran, 5), view), "done");
  assert.equal(column({ ...ran, updated: 6 }, view), "todo");
  assert.equal(column({ ...ran, updated: 7, activity: "r2/completed/7/" }, view), "review");
  // A position chosen in Settled keeps that place too.
  const rows = [shut(ran, 5), { ...b, activity: "r3", updated: 9 }];
  const drop = { id: ran.id, target: "done", move: "settle", slot: { before: b.id } };
  const sorted = follow(rows, placed, drop);
  assert.deepEqual(arrange(rows, sorted).done.map(x => x.id), [ran.id, b.id]);
  assert.equal(column({ ...ran, updated: 6 }, sorted), "todo");
});

test("durations never invent negative or invalid times", () => {
  assert.deepEqual([0, 59, 60, 3682, 90000, -1, NaN].map(s => duration(10, 10 + s * 1000)),
    ["0s", "59s", "1m 0s", "1h 1m", "1d 1h", "", ""]);
});
test("a limit's reset counts only if T3 reports one later than the stop", () => {
  const stop = "2027-01-01T10:00:00.000Z";
  assert.equal(limitReset("2027-01-01T10:42:00.000Z", stop), Date.parse("2027-01-01T10:42:00.000Z"));
  for (const reset of [null, undefined, "", "soon", stop, "2027-01-01T09:59:59.000Z"]) assert.equal(limitReset(reset, stop), undefined);
  for (const unknown of [null, undefined, "earlier"]) assert.equal(limitReset("2027-01-01T10:42:00.000Z", unknown), undefined);
});
test("a reset counts down, then says only that its time has passed", () => {
  assert.deepEqual([2530, 1, 0, -60].map(s => resetText(1e6 + s * 1000, 1e6)),
    ["Resets in 42m 10s", "Resets in 1s", "Reset time passed", "Reset time passed"]);
});
test("a limited card says Resumes only when T3 will resume it", () => {
  assert.equal(resetText(1e6 + 2530000, 1e6, true), "Resumes in 42m 10s");
  assert.equal(resetText(1e6, 1e6, true), "Reset time passed");
});
test("Review keeps Needs you, New and Seen apart in every order, with projects inside them", () => {
  const seen = { ...ran, updated: 99, pinned: true };
  const fresh = { ...open(b), title: "Zebra", unread: true, updated: 50 };
  const woken = { ...ran, id: "woken", title: "Yak", wokeAt: "2026-12-01T09:00:00.000Z", updated: 40 };
  const rows = [seen, woken, fresh, { ...c, title: "Zulu" }];
  const parts = view => arrange(rows, view).review.map(card => section(card, "review", view));
  for (const sort of ["recent", "oldest", "title", "manual"]) for (const byProject of [true, false]) {
    assert.deepEqual(parts({ ...defaults, sort, byProject }), ["needs", "fresh", "fresh", "seen"]);
  }
  // Turned off, each order is what it was before there were sections.
  const off = { ...defaults, sections: false, sort: "title" };
  assert.deepEqual(parts(off), [null, null, null, null]);
  assert.deepEqual(arrange(rows, off).review.map(x => x.title), ["Design", "Yak", "Zebra", "Zulu"]);
  // No other column has sections, and no order crosses one.
  assert.equal(section(fresh, "todo", defaults), null);
  assert.equal(sameGroup(seen, woken, "review", defaults), false);
  assert.equal(sameGroup(seen, woken, "todo", defaults), true);
  assert.equal(move(rows, defaults, seen.id, "review", woken.id), defaults);
  assert.deepEqual(move(rows, defaults, woken.id, "review", fresh.id).order, [woken.id, fresh.id]);
});
test("snoozed threads are listed by wake time, within the project and search", () => {
  const nap = (id, snoozedUntil, more) => ({ ...ran, id, snoozedUntil, ...more });
  const rows = [nap("never", "9999-12-31T00:00:00.000Z"), nap("late", "2027-01-02T09:00:00.000Z", { projectId: "m2:A" }),
    nap("soon", "2027-01-01T09:00:00.000Z", { keywords: "Snoozed" }), ran];
  const ids = (view, query) => sleepers(rows, { ...defaults, ...view }, query).map(card => card.id);
  assert.deepEqual(ids({ sort: "title", byProject: true }), ["soon", "late", "never"]);
  assert.deepEqual(ids({ project: "m2:A" }), ["late"]);
  assert.deepEqual(ids({}, "snoozed design"), ["soon"]);
  assert.deepEqual(ids({ snoozed: false }), []);
});
test("a wake time names its day unless that is today", () => {
  const at = (day, hour = 9) => new Date(2027, 0, day, hour).getTime();
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(at(7));
  const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(at(8));
  assert.deepEqual([at(1, 23), at(2, 0), at(7), at(8)].map(time => dayBefore(time, at(1, 22))), ["", "tomorrow ", weekday + " ", date + " "]);
});
test("the parts of the board are on until turned off, also in a view saved before they existed", () => {
  const parts = value => { const { sections, snoozed, usage, foldSeen, foldSnoozed } = decode(value); return [sections, snoozed, usage, foldSeen, foldSnoozed]; };
  assert.deepEqual(parts('{"sort":"title"}'), [true, true, true, false, false]);
  const off = { ...defaults, sections: false, snoozed: false, usage: false, foldSeen: true, foldSnoozed: true };
  assert.deepEqual(parts(JSON.stringify(off)), [false, false, false, true, true]);
});
test("the map is offered until turned off, and a saved view starts on the columns", () => {
  const map = value => { const view = decode(value); return [view.map, view.layout, view.mapOf]; };
  assert.deepEqual(map('{"sort":"title"}'), [true, "columns", ""]);
  assert.deepEqual(map('{"map":false,"layout":"map","mapOf":"m1:1"}'), [false, "map", "m1:1"]);
  assert.deepEqual(map('{"map":"no","layout":"wall","mapOf":7}'), [true, "columns", ""]);
});
test("review navigation prioritises requests and wraps, skipping read cards", () => {
  const unread = { ...open(b), unread: true };
  const list = [open(a), unread, c];
  const visited = new Set();
  assert.equal(nextReview(list, visited), c);
  assert.equal(nextReview(list, visited), unread);
  const another = { ...unread, id: "later" };
  assert.equal(nextReview([c, open(b), another], visited), another);
  assert.equal(nextReview([c, open(b)], visited), c);
  assert.equal(nextReview([open(a)]), undefined);
  assert.equal(matches({ ...c, asks: "approval" }, "approval"), true);
  assert.equal(matches({ ...c, asks: "input" }, "question"), true);
  assert.equal(matches({ ...c, failed: true }, "failed"), true);
  assert.equal(moveLabel("board", "done", "done"), "Restore to Settled");
});
test("the next thread from a conversation carries on the board's cycle without offering the open one", () => {
  const unread = { ...open(b), unread: true };
  const woken = { ...open(d), id: "woken", wokeAt: "2026-12-01T09:00:00.000Z" };
  const list = [unread, c, open(a), woken];
  assert.deepEqual(outstanding(list).map(x => x.id), [b.id, c.id, "woken"]);
  assert.deepEqual(outstanding(list, c.id).map(x => x.id), [b.id, "woken"]);
  // The board opened the request. The conversation goes on to what is left, and the board then ends the same cycle.
  const visited = new Set();
  assert.equal(nextReview(list, visited), c);
  assert.equal(nextReview(list, visited, c.id), unread);
  assert.equal(nextReview(list, visited), woken);
  // A new cycle starts with the most urgent thread, except the open one.
  assert.equal(nextReview(list, visited, woken.id), c);
  assert.equal(nextReview(list, visited, c.id), unread);
});
test("a request opened from its card or the sidebar does not come round again in the same cycle", () => {
  const second = { ...c, id: "second" };
  const visited = new Set();
  assert.equal(nextReview([c, second], visited, c.id), second);
  const late = { ...c, id: "late" };
  assert.equal(nextReview([c, second, late], visited, second.id), late);
});
test("an open thread with nothing else waiting has no next one and keeps the cycle", () => {
  const visited = new Set([c.id]);
  assert.equal(nextReview([c, open(a)], visited, c.id), undefined);
  assert.deepEqual([...visited], [c.id]);
  const late = { ...c, id: "late" };
  assert.equal(nextReview([c, late], visited), late);
});
test("group and quick filter moves leave other projects and hidden peers alone", () => {
  const view = decode(JSON.stringify({ byProject: true, foldTodo: true, foldDone: true }));
  assert.ok(view.byProject && view.foldTodo && view.foldDone);
  const x = { ...open(a), unsent: true };
  const y = { ...x, id: "y", updated: 3 };
  const other = { ...open(b), unsent: true };
  const hidden = { ...x, id: "h", updated: 4, unsent: false };
  const rows = [other, x, y, hidden];
  const moved = follow(rows, view, { id: x.id, target: "review", move: "board", filter: "unsent", slot: { before: y.id } });
  assert.deepEqual(moved.order, [x.id, y.id]);
  assert.deepEqual(arrange(rows, moved).review, [x, y, hidden, other]);
});

test("grouped settlements keep independent arrival times and mark only drawn peers", () => {
  const rows = [800, 900, 1000, 1100].map(t => ({ ...(t < 1000 ? a : b), id: String(t), updated: t }));
  const view = move(rows, { ...defaults, byProject: true }, "800", "done", "900");
  const added = [...rows, { ...a, id: "930", updated: 930 }];
  const reordered = move(added, view, "1000", "done", "1100");
  assert.deepEqual(arrange(added, reordered).done.map(x => x.id), ["930", "800", "900", "1000", "1100"]);
  const page = Array.from({ length: 50 }, (_, i) => ({ ...a, id: String(i) }));
  assert.equal(markerAfter(page, a, "done", view, "51"), "49");
  assert.equal(markerAfter(page, a, "done", view, "45"), undefined);
  assert.equal(markerAfter(page, b, "done", view), undefined);
});
test("un-settling keeps the destination after losing a search match", () => {
  const row = open(a);
  const view = accept([row], defaults, { id: a.id, move: "unsettle", target: "todo" }, "settled");
  assert.equal(column(row, view), "todo");
  assert.deepEqual(arrange([row], view, "settled").todo, []);
  assert.equal(arrange([{ ...row, progressLabel: "Latest update", progress: "Running tests" }], view, "update").todo.length, 0);
});

test("stage rejects missing imports, altered files, fixtures, stale and unchecked output", t => {
  const root = mkdtempSync(join(tmpdir(), "threadwall-package-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "assets"));
  const write = (name, text) => writeFileSync(join(root, name), text);
  write("index.html", '<script src="/assets/index.js"></script>');
  write("epub-preview.html", "<html></html>");
  write("T3-LICENSE.txt", "T3 Tools");
  write("third-party-licenses.json", "[]");
  write("assets/_chat-test.js", '"threadwall.view.v1"');
  write("assets/index.js", "import(\x60./main.js\x60)");
  const source = sourceDigest();
  assert.throws(() => recordBuild(root, true, source), /requires/);
  write("assets/main.js", "window.fixtureShells=[]");
  assert.throws(() => recordBuild(root, true, source), /Fixture/);
  write("assets/main.js", "export default 1");
  assert.throws(() => recordBuild(root, true, source), /Missing Threadwall home/);
  write("assets/_chat-test.js", '"threadwall.view.v1";"threadwall.enabled.v1"');
  assert.throws(() => recordBuild(root, true, "other"), /Source changed/);
  recordBuild(root, false, source);
  assert.throws(() => verify(root), /browser tests/);
  verify(root, false);
  rmSync(join(root, "threadwall-build.json"));
  recordBuild(root, true, source);
  verify(root);
  write("assets/main.js", "export default 2");
  assert.throws(() => verify(root), /Changed build file/);
  rmSync(join(root, "assets/main.js"));
  assert.throws(() => verify(root), /requires/);
});
