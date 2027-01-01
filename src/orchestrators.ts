/**
 * Remembers on this device which threads act as orchestrators, and adds the Route plan chip to their next message.
 * Depends on T3's local storage events, so cards, the prompt box and other windows change together, and on its
 * message context, which hands a record of an unknown kind to the agent as it is.
 * Holds card ids and view choices only, never a title or message.
 */
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { OrchestrationMessageContext, UnknownContextRecord } from "@t3tools/contracts/composerContext";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { toKindScopedComposerContextId } from "@t3tools/shared/composerContextReferences";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import type { DraftId } from "../composerDraftStore";
import { subscribeLocalStorageKey, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { readThreadShell } from "../state/entities";
import { readThreadwallEnabled, useThreadwallEnabled } from "./Integration";
import { decode as decodeView, VIEW_KEY } from "./model";
import { planPath, ROUTE_PLAN_KIND, routePlanPayload } from "./plan";

/**
 * `told` is set once a message with the Route plan chip has been sent. Until then, `again` says that one went before,
 * and `added` that the map's request made the mark, so that cancelling takes it back.
 */
type Marked = { told: boolean; again?: true; added?: true };
export type MapView = "areas" | "all";
type Marks = Readonly<Record<string, Marked>>;
/**
 * `view` is a choice made on the map, which a thread can have without being marked. `started` is set once the thread
 * was seen to have started others, as T3 stops listing them when they rest. Only `told` marks one.
 */
type Entry = { told?: boolean; again?: true; added?: true; view?: MapView; started?: true };
type Entries = Readonly<Record<string, Entry>>;

const MARKS_KEY = "threadwall.orchestrators.v1";
const MOST_MARKS = 200;
const NONE: Entries = {};

const draftMark = (draftId: string) => `draft:${draftId}`;

function decode(value: string | null): Entries {
  try {
    const data: unknown = JSON.parse(value ?? "{}");
    if (typeof data !== "object" || data === null || Array.isArray(data)) return NONE;
    return Object.fromEntries(Object.entries(data).flatMap(([id, mark]) => typeof mark !== "object" || mark === null ? [] :
      [[id, { ...("told" in mark && { told: mark.told === true }), ...("again" in mark && mark.again === true && { again: true as const }),
        ...("added" in mark && mark.added === true && { added: true as const }),
        ...("view" in mark && (mark.view === "areas" || mark.view === "all") && { view: mark.view }),
        ...("started" in mark && mark.started === true && { started: true as const }) }]]));
  } catch {
    return NONE;
  }
}

let text: string | null = null;
let entries = NONE;
let marks: Marks = {};
let starters: readonly string[] = [];
/** The same objects until the stored text changes, as React's store hook requires. */
function readEntries() {
  let stored: string | null = null;
  try { stored = localStorage.getItem(MARKS_KEY); } catch { /* No storage means no marks. */ }
  if (stored !== text) {
    text = stored;
    entries = decode(stored);
    marks = Object.fromEntries(Object.entries(entries).flatMap(([id, { told, again, added }]) => told === undefined ? [] : [[id, { told, ...(again && { again }), ...(added && { added }) }]]));
    starters = Object.keys(entries).filter(id => entries[id]!.started);
  }
  return entries;
}
const readMarks = () => { readEntries(); return marks; };
const readStarters = () => { readEntries(); return starters; };

/**
 * Saves the entries, newest last. When there are too many, threads that nobody marked go first, except those of
 * `listed`, and then the oldest. Returns false when the device refuses.
 */
function save(next: [string, Entry][], listed: string[] = []) {
  let over = next.length - MOST_MARKS;
  const fitting = next.filter(([id, { told, view }]) => !(over > 0 && told === undefined && view === undefined && !listed.includes(id) && over--));
  const kept = Object.fromEntries(fitting.slice(-MOST_MARKS));
  if (JSON.stringify(kept) === JSON.stringify(readEntries())) return true;
  writeLocalStorageValue<unknown, unknown>(MARKS_KEY, kept, null, Schema.Unknown);
  return JSON.stringify(readEntries()) === JSON.stringify(decode(JSON.stringify(kept)));
}

const others = (...ids: string[]) => Object.entries(readEntries()).filter(([id]) => !ids.includes(id));

const watchMarks = (changed: () => void) => subscribeLocalStorageKey(MARKS_KEY, changed);
const watchView = (changed: () => void) => subscribeLocalStorageKey(VIEW_KEY, changed);

export const useOrchestratorMarks = () => useSyncExternalStore(watchMarks, readMarks);
export const useStarters = () => useSyncExternalStore(watchMarks, readStarters);
/** Keeps which threads have started others. They never take the place of a marked one, as nobody chose them. */
export function rememberStarters(ids: string[]) {
  const known = readEntries();
  const fresh = ids.filter(id => !known[id]?.started);
  if (fresh.length) save([...fresh.map(id => [id, { ...known[id], started: true }] as [string, Entry]), ...others(...fresh)], ids);
}

/** A thread that moved to another computer takes its choices along. Its plan stays behind, so the agent is asked again. */
export function followMoves(moves: ReadonlyMap<string, string>) {
  for (const [from, to] of moves) {
    const all = readEntries();
    if (!all[from]) continue;
    const { told, again: _, added: __, ...kept } = all[from];
    save([...others(from, to), [to, { ...(told !== undefined && { told: false }), ...kept, ...all[to] }]]);
  }
}

let viewText: string | null = null;
let mapEnabled = true;
/** Route map in Settings, which also governs the prompt box option, the chip and the badge. Every card asks, so a view is decoded once. */
function readMapEnabled() {
  let stored: string | null = null;
  try { stored = localStorage.getItem(VIEW_KEY); } catch { /* No storage means the defaults. */ }
  if (stored !== viewText) {
    viewText = stored;
    mapEnabled = decodeView(stored).map;
  }
  return mapEnabled;
}
const useMapEnabled = () => useSyncExternalStore(watchView, readMapEnabled);
/** Whether prompt boxes have the option. Without it, they are T3's own. */
export const useOrchestratorOffered = () => [useThreadwallEnabled(), useMapEnabled()].every(Boolean);

/** Whether the card of this thread or draft carries the badge. */
export function useIsOrchestrator(id: string) {
  const marked = Object.hasOwn(useOrchestratorMarks(), id);
  return useMapEnabled() && marked;
}

/** Turning it on again asks the agent again. Returns false when the device refuses. */
const setOrchestrator = (id: string, on: boolean) => {
  const { told: _, again: __, added: ___, ...kept } = readEntries()[id] ?? {};
  const next = others(id);
  if (on || Object.keys(kept).length) next.push([id, { ...kept, ...(on && { told: false }) }]);
  return save(next);
};

/** The Route plan goes with the thread's next message, even if it has been sent before. */
export function askAgain(id: string) {
  const { told, again, added, ...kept } = readEntries()[id] ?? {};
  return save([...others(id), [id, { ...kept, told: false, ...(told || again ? { again: true } : (added || told === undefined) && { added: true }) }]]);
}
/** It counts as given, so the thread stays an orchestrator and its next message goes without the Route plan. */
function markTold(id: string) {
  const { again: _, added: __, ...kept } = readEntries()[id]!;
  return save([...others(id), [id, { ...kept, told: true }]]);
}
/** Leaves the thread as it was before the request: an orchestrator, or one without the option. */
export function cancelAsking(id: string) {
  const mark = readMarks()[id];
  return mark?.told !== false || (mark.added ? setOrchestrator(id, false) : markTold(id));
}

/** Remembers how the map shows one orchestrator, without marking it as one. */
export const chooseMapView = (id: string, view: MapView) => save([...others(id), [id, { ...readEntries()[id], view }]]);
const readMapView = (id: string) => readEntries()[id]?.view;
export const useMapView = (id: string) => useSyncExternalStore(watchMarks, () => readMapView(id));

/** The prompt box a message comes from. A new thread has its draft's card until its server has the thread. */
export type PromptBox = { draftId: DraftId | null; threadRef: ScopedThreadRef };

/** The stored mark of a prompt box, under either of its names. */
const markOf = ({ draftId, threadRef }: PromptBox, all: Marks) =>
  [scopedThreadKey(threadRef), ...(draftId ? [draftMark(draftId)] : [])].find(id => Object.hasOwn(all, id));

export function usePromptMark(box: PromptBox): Marked | undefined {
  const all = useOrchestratorMarks();
  const id = markOf(box, all);
  return id === undefined ? undefined : all[id];
}

/** As `setOrchestrator`. Editing a queued message also has a draft, but its thread already exists. */
export function setPromptMark(box: PromptBox, on: boolean) {
  const { draftId, threadRef } = box;
  const id = draftId && !readThreadShell(threadRef) ? draftMark(draftId) : scopedThreadKey(threadRef);
  const marked = markOf(box, readMarks());
  return setOrchestrator(on ? id : marked ?? id, on);
}

/** Once a draft is sent, its card is the thread's, and so is its mark. */
function adoptDraft(draftId: string, threadKey: string) {
  const mark = readEntries()[draftMark(draftId)];
  if (mark) save([...others(draftMark(draftId), threadKey), [threadKey, mark]]);
}

/** What one message adds: a reference at the end of its text, and the record that the reference names. */
type RoutePlanNote = { text: string; record: UnknownContextRecord };

/**
 * The instructions, if this message should carry them. A command goes alone, and so do attachments without words, which
 * T3 recognises by their exact text. Then the instructions wait for the next message.
 */
export function routePlanFor({ text, multiple, ...box }: PromptBox & { text: string; multiple: boolean }): RoutePlanNote | null {
  if (multiple || !text.trim() || text.trimStart().startsWith("/") || !readThreadwallEnabled() || !readMapEnabled()) return null;
  const all = readMarks();
  const id = markOf(box, all);
  if (id === undefined || all[id]!.told) return null;
  const { threadId } = box.threadRef;
  const record: UnknownContextRecord = { version: 1, kind: ROUTE_PLAN_KIND, label: "Route plan",
    contextId: toKindScopedComposerContextId(ROUTE_PLAN_KIND, threadId), payload: routePlanPayload(planPath(threadId)) };
  return { record, text: "\n\n" + formatInlineContextReference(record) };
}

export const withRoutePlan = (context: OrchestrationMessageContext | undefined, note: RoutePlanNote | null) =>
  note ? { version: 1 as const, ...context, records: [...context?.records ?? [], note.record] } : context;

/** Runs once T3's server has the message, with or without the chip, because a draft's mark moves either way. */
export function routePlanSent(note: RoutePlanNote | null, { draftId, threadRef }: PromptBox) {
  const key = scopedThreadKey(threadRef);
  if (draftId) adoptDraft(draftId, key);
  // Turned off while the message was on its way, it stays off.
  if (note && Object.hasOwn(readMarks(), key)) markTold(key);
}
