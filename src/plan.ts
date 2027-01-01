/**
 * The route plan: a small file an orchestrator keeps about its threads.
 * Names the file, holds the instructions sent to the agent, and reads what
 * the agent wrote without trusting it. Imports nothing, so Node can test it.
 */
/** `done` is only for an item without a thread of its own. Otherwise T3's thread says whether it is finished. */
export type PlanItem = { id: string; title: string; thread?: string; done?: true; area?: string; after: string[]; minutes?: number };
/** `updated` is when the agent says it last went over the plan. T3 does not tell when the file changed. */
export type Plan = { items: PlanItem[]; ignored: number; updated?: number };

/** The kind of message context that carries the instructions. T3 passes unknown kinds on to the agent. */
export const ROUTE_PLAN_KIND = "route-plan";

const MOST_ITEMS = 1000;
const LONGEST_TITLE = 160;
const LONGEST_AREA = 40;
/** Turns shorter than this after an update are ordinary, and two computers' clocks can differ by a little. */
const GRACE_MS = 30 * 60_000;
const AHEAD_MS = 10 * 60_000;

/** Relative to the agent's working folder. Thread ids contain characters that Windows refuses in a name. */
export const planPath = (threadId: string) =>
  `.threadwall/${threadId.replace(/[^A-Za-z0-9_-]+/g, "-")}.json`;

/** What the agent reads. Every word costs tokens, and the wording decides whether the map works. */
export const routePlanPayload = (path: string): { purpose: string; file: string; rules: string[]; example: object } => ({
  purpose: "You may act as an orchestrator. If your work needs two or more T3 threads, even if most of them start later, keep a plan in this file so Threadwall can draw it.",
  file: path,
  rules: [
    "If .threadwall/.gitignore is missing, create it with a single line: *",
    "Write the file before you start the first thread. List every piece of work, including work on hold. Add each thread id once its thread exists.",
    "after holds the ids of the items that must finish first. Leave it empty when nothing must.",
    "area and minutes are optional. Use 3 to 10 areas in a large project. Only add minutes you can justify.",
    "Update the file when you start a thread, when a piece of work ends, when the plan changes, and before you ask the user to decide something. Each time, go over every item and set updated to the current UTC time.",
    "If an item has no thread of its own, such as a decision or one of several items in the same thread, set done to true as soon as it is finished, even while that thread goes on. Record no other progress.",
  ],
  example: { version: 1, updated: "2027-01-01T09:30:00Z", items: [{ id: "beta", title: "Beta build", thread: "thread id", area: "Release", after: ["map-tiles"], minutes: 50 }] },
});

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One line of text, or nothing. Cut by character, so an emoji never breaks in two. */
const line = (value: unknown, longest = Infinity) =>
  typeof value === "string" ? [...value.replace(/\s+/g, " ").trim()].slice(0, longest).join("") : "";

/** A time without a zone could be hours out, and one still to come was made up. */
function moment(value: unknown, now: number) {
  const at = typeof value === "string" && /T.*(Z|[+-]\d\d:?\d\d)$/.test(value) ? Date.parse(value) : NaN;
  return at <= now + AHEAD_MS ? at : undefined;
}

/** Whether the orchestrator has finished a turn since without keeping its plan up, or nobody can tell. */
export function ageOfPlan({ updated }: Plan, finished: number | undefined): "behind" | "undated" | null {
  if (finished === undefined) return null;
  return updated === undefined ? "undated" : finished - updated > GRACE_MS ? "behind" : null;
}

/** Reads what the agent wrote. Null means the file is not a plan, which is different from an empty one. */
export function parsePlan(text: string, now = Date.now()): Plan | null {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (!record(data) || data.version !== 1 || !Array.isArray(data.items)) return null;

  const entries: { item: PlanItem; after: unknown[] }[] = [];
  const ids = new Set<string>();
  let ignored = Math.max(0, data.items.length - MOST_ITEMS);
  for (const value of data.items.slice(0, MOST_ITEMS)) {
    const id = record(value) ? line(value.id) : "";
    const title = record(value) ? line(value.title, LONGEST_TITLE) : "";
    if (!record(value) || !id || !title || ids.has(id)) { ignored++; continue; }
    ids.add(id);
    const item: PlanItem = { id, title, after: [] };
    const thread = line(value.thread), area = line(value.area, LONGEST_AREA);
    if (thread) item.thread = thread;
    if (value.done === true) item.done = true;
    if (area) item.area = area;
    if (typeof value.minutes === "number" && Number.isFinite(value.minutes) && value.minutes > 0) item.minutes = value.minutes;
    else if (value.minutes !== undefined) ignored++;
    // A single link outside a list still counts. Without it, blocked work would look ready.
    entries.push({ item, after: Array.isArray(value.after) ? value.after : value.after ? [value.after] : [] });
  }
  // Links can point forwards, so they wait until every id is known.
  for (const { item, after } of entries) for (const value of after) {
    const id = line(value);
    if (!ids.has(id) || id === item.id) ignored++;
    else if (!item.after.includes(id)) item.after.push(id);
  }
  const updated = moment(data.updated, now);
  return { items: entries.map(entry => entry.item), ignored, ...(updated !== undefined && { updated }) };
}
