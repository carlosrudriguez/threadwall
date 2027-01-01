/**
 * Derive visible columns and manual placements from T3 thread snapshots, and what a move asks of T3.
 * Only identifiers and view choices are serialised, never conversation content.
 */
/** "done" is the Settled column. Saved views and themes use these ids, so they never change. */
export const lanes = ["todo", "running", "review", "done"] as const;
export type Lane = (typeof lanes)[number];
export type Card = {
  id: string;
  title: string;
  projectId: string;
  project: string;
  updated: number;
  /** When its latest run began, or the thread itself before any run. Unlike `updated`, it holds still during a run. */
  begun?: number;
  /** When it reached its column, if T3 dates that apart from the last update. Only the order uses it. */
  arrived?: number;
  status: string;
  lane: Lane;
  /** Whether the card must spell out its status. Unset, only when T3's own label is not showing one. */
  explains?: boolean;
  unread?: boolean;
  failed?: boolean;
  unsent?: boolean;
  started?: number | undefined;
  finished?: number | undefined;
  requested?: number | undefined;
  /** When the usage limit that stopped its run resets, if T3 recorded that. */
  resets?: number | undefined;
  /** T3 has been told to carry on by itself at that time. */
  resumes?: boolean | undefined;
  /** When T3 wakes the thread. Set only while it is snoozed, which keeps the card out of every column. */
  snoozedUntil?: string;
  /** What a limited thread does when it wakes: T3 resumes it, or it goes to Review as it is. */
  wakes?: "resume" | "review" | undefined;
  progress?: string | undefined;
  progressLabel?: string | undefined;
  detail?: string;
  branch?: string;
  provider?: string;
  /** Other text the card shows, for search only. */
  keywords?: string;
  pinned?: boolean;
  urgent?: boolean;
  /** T3 has settled the thread. Its card belongs in Settled, or in Review until its result is seen. */
  settled?: boolean;
  /** T3 would take a request to settle or un-settle the thread now. */
  settles?: boolean;
  /** When T3 settled and un-settled the thread last. A change shows what has become of a move on its way to T3. */
  settling?: string;
  /** Where a card in Settled goes once un-settled. An urgent one can only go to Review. */
  reopens?: "todo" | "review" | "urgent";
  /** Its last run. Something new in the thread always changes it, and settling never does. */
  activity?: string;
  /** What an urgent card waits for. */
  asks?: string | undefined;
  wokeAt?: string | undefined;
};
export const titles = { todo: "To do", running: "Working", review: "Review", done: "Settled" };
export const sorts = { recent: "Recent first", oldest: "Oldest first", title: "Title", manual: "Manual" };
export type View = {
  project: string;
  sort: keyof typeof sorts;
  focus: boolean;
  compact: boolean;
  byProject: boolean;
  foldTodo: boolean;
  foldDone: boolean;
  /** Switches of Threadwall's page in Settings, on until turned off there. */
  sections: boolean;
  snoozed: boolean;
  usage: boolean;
  /** The route map, with its option in the prompt box and its badge. Off hides all of them. */
  map: boolean;
  layout: "columns" | "map";
  /** The card of the orchestrator the map showed last. */
  mapOf: string;
  foldSeen: boolean;
  foldSnoozed: boolean;
  order: string[];
  ranks: Record<string, string>;
  /**
   * `unread` marks a place that lasts only while its thread stays unread. `run` is the thread's activity at
   * the time, and outlasts settling and Undo, which change the stamp. A thread that never ran has only its stamp.
   */
  placements: Record<string, { lane: Lane; stamp: string; unread?: true; run?: string }>;
};
export const defaults: View = {
  byProject: false, foldTodo: false, foldDone: false, foldSeen: false, foldSnoozed: false,
  sections: true, snoozed: true, usage: true, map: true, layout: "columns", mapOf: "",
  project: "", sort: "recent", focus: false, compact: false, order: [], ranks: {}, placements: {},
};

export const VIEW_KEY = "threadwall.view.v1";
export function loadView() {
  try { return decode(localStorage.getItem(VIEW_KEY)); } catch { return decode(null); }
}

export function decode(value: string | null): View {
  try {
    const data = JSON.parse(value || "{}");
    return {
      project: typeof data.project === "string" ? data.project : "",
      sort: Object.hasOwn(sorts, data.sort) ? data.sort : "recent",
      byProject: data.byProject === true,
      foldTodo: data.foldTodo === true,
      foldDone: data.foldDone === true,
      foldSeen: data.foldSeen === true,
      foldSnoozed: data.foldSnoozed === true,
      sections: data.sections !== false,
      snoozed: data.snoozed !== false,
      usage: data.usage !== false,
      map: data.map !== false,
      layout: data.layout === "map" ? "map" : "columns",
      mapOf: typeof data.mapOf === "string" ? data.mapOf : "",
      compact: data.compact === true,
      focus: data.focus === true,
      order: Array.isArray(data.order) ? [...new Set<string>(data.order.filter((id: unknown) => typeof id === "string"))] : [],
      ranks: Object.fromEntries(Object.entries(data.ranks ?? {}).filter(([, v]) => typeof v === "string")),
      placements: Object.fromEntries(Object.entries(data.placements ?? {}).filter(([, item]) =>
        item && typeof item === "object" && "lane" in item && lanes.includes(item.lane as Lane) &&
        "stamp" in item && typeof item.stamp === "string")),
    } as View;
  } catch {
    return defaults;
  }
}

function stamp(card: Card) {
  return [card.updated, (card.activity ?? "") + (card.asks ?? "")].join("|");
}

/** Work in progress and open requests, which no board move may conceal. */
const live = (card: Card) => !!card.urgent || !!card.wokeAt || card.lane === "running";

/** A quiet card keeps its rank until its next run, even if it is settled, renamed or restored meanwhile. */
function rankStamp(card: Card, lane: Lane) {
  return card.activity && !live(card) ? [card.activity, lane].join("|")
    : [stamp(card), lane, !!card.urgent, card.wokeAt ?? ""].join("|");
}

export function effectiveProject(keys: ReadonlySet<string>, saved: string) {
  return keys.has(saved) ? saved : "";
}

/** The project a new thread most likely belongs to: where work last began, or the first one. */
export function suggestProject<T extends { id: string }>(cards: Card[], projects: T[]): T | undefined {
  const latest = new Map<string, number>();
  for (const { projectId, begun = 0 } of cards) latest.set(projectId, Math.max(begun, latest.get(projectId) ?? 0));
  const at = (project: T) => latest.get(project.id) ?? 0;
  return projects.reduce<T | undefined>((best, project) => best && at(best) >= at(project) ? best : project, undefined);
}

/** Whether the board alone may show the card in this column. Only T3 decides what is settled. */
function holds(card: Card, target: Lane) {
  if (card.lane === target) return true;
  return !card.settled && !live(card) && target !== "running" && target !== "done";
}

/** What a move takes: only the board's own view, or T3 settling or un-settling the thread first. */
export type Move = "board" | "settle" | "unsettle";

/** The card as T3 will show it after the move. */
export function land<T extends Card>(card: T, move: Move): T {
  if (move === "settle") {
    return { ...card, lane: "done", settled: true, reopens: card.urgent ? "urgent" : card.lane === "todo" ? "todo" : "review",
      urgent: false, asks: undefined, wokeAt: undefined, arrived: Infinity };
  }
  if (move === "board" || !card.reopens) return card;
  const urgent = card.reopens === "urgent";
  return { ...card, lane: urgent ? "review" : card.reopens, settled: false, urgent, arrived: Infinity };
}

/** How the card can go from the column it is in to another, or null if it cannot. */
export function moveFor(card: Card, from: Lane, target: Lane): Move | null {
  if (from === target) return "board";
  if (from === "done") return card.settles && holds(land(card, "unsettle"), target) ? "unsettle" : null;
  if (target === "done" && !card.settled) return card.settles ? "settle" : null;
  return holds(card, target) ? "board" : null;
}

export function column(card: Card, view: View): Lane {
  const saved = view.placements[card.id];
  if (!saved) return card.lane;
  if (saved.unread) {
    const waits = card.lane === "done" && card.unread && saved.stamp === stamp(card);
    return waits ? saved.lane : card.lane;
  }
  const current = saved.run === undefined ? saved.stamp === stamp(card) : saved.run === card.activity;
  return current && holds(card, saved.lane) ? saved.lane : card.lane;
}

/**
 * Returns cards marked unread to Review, wherever they were, and forgets the marks it handled.
 * A settled thread needs a place of its own there. T3 leaves it settled, and its record then looks the same
 * as that of a thread settled after it was marked, which belongs in Settled.
 */
export function followUnread(cards: Card[], placements: View["placements"], marked: Set<string>) {
  let next = placements;
  for (const card of cards) {
    if (!card.unread || !marked.delete(card.id)) continue;
    const { [card.id]: saved, ...others } = next;
    if (card.lane === "done") next = { ...others, [card.id]: { lane: "review", stamp: stamp(card), unread: true } };
    else if (saved) next = others;
  }
  return next;
}

export const filters = {
  approval: "Approvals", question: "Questions", failed: "Failures", unread: "Unread", unsent: "Unsent replies",
};
export type Filter = keyof typeof filters;
export const filterKeys = Object.keys(filters) as Filter[];

export function matches(card: Card, filter: Filter) {
  switch (filter) {
    case "approval": return card.asks === "approval";
    case "question": return card.asks === "input" || card.asks === "action" || card.asks === "request";
    case "failed": return !!card.failed;
    case "unread": return !!card.unread;
    case "unsent": return !!card.unsent;
  }
}

/** What still waits for someone: decisions and unseen outcomes, without the conversation that is open. */
export function outstanding(cards: Card[], openId?: string | null) {
  return cards.filter(c => c.id !== openId && (c.urgent || c.unread || c.wokeAt));
}

/**
 * Cycle through outstanding decisions before unseen outcomes, even under a title or manual sort.
 * From a conversation, that one counts as visited, however it was opened.
 */
export function nextReview(cards: Card[], visited?: Set<string>, openId?: string | null) {
  const waiting = outstanding(cards, openId);
  // Leaves the cycle alone, so a thread that arrives later still comes before those already visited.
  if (!waiting.length) return undefined;
  if (openId && outstanding(cards).length > waiting.length) visited?.add(openId);
  const first = () => {
    const left = waiting.filter(c => !visited?.has(c.id));
    return left.find(c => c.urgent) ?? left[0];
  };
  let next = first();
  if (visited) {
    if (!next) {
      visited.clear();
      next = first();
    }
    if (next) visited.add(next.id);
  }
  return next;
}

export function duration(start: number, end: number) {
  const seconds = Math.floor((end - start) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return Math.floor(hours / 24) + "d " + hours % 24 + "h";
  if (hours) return hours + "h " + minutes % 60 + "m";
  return minutes ? minutes + "m " + seconds % 60 + "s" : seconds + "s";
}

/** When the limit that stopped a run resets. A time from before the stop is an old reading, so it says nothing. */
export function limitReset(resetAt: string | null | undefined, stoppedAt: string | null | undefined) {
  const reset = Date.parse(resetAt ?? "");
  return reset > Date.parse(stoppedAt ?? "") ? reset : undefined;
}

/** Once the time has passed, only T3 can tell whether the limit has lifted. */
export function resetText(resets: number, now: number, resumes = false) {
  return resets > now ? (resumes ? "Resumes in " : "Resets in ") + duration(now, resets) : "Reset time passed";
}

/** The day before a clock time, which today needs none: "tomorrow ", "Mon " or "18 Jan ". */
export function dayBefore(at: number, now: number) {
  const day = (time: number) => {
    const date = new Date(time);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  };
  const days = day(at) - day(now);
  if (days < 2) return days === 1 ? "tomorrow " : "";
  return new Intl.DateTimeFormat(undefined, days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" }).format(at) + " ";
}

export function moveLabel(kind: Move, target: Lane, original: Lane) {
  if (kind === "settle") return "Settle thread";
  if (kind === "unsettle") return "Un-settle and move to " + titles[target];
  return (target === original ? "Restore to " : "Move to ") + titles[target];
}

/** Review's sections, in order. Needs you and New ask for a look. Seen has had one. */
export const sections = { needs: "Needs you", fresh: "New", seen: "Seen" };
export type Section = keyof typeof sections;
const sectionKeys = Object.keys(sections) as Section[];

export function section(card: Card, lane: Lane, view: View): Section | null {
  if (lane !== "review" || !view.sections) return null;
  return card.urgent ? "needs" : card.unread || card.wokeAt ? "fresh" : "seen";
}

/** What an order within a column may not cross. */
export const groupOf = (card: Card, lane: Lane, view: View) =>
  [view.byProject ? card.projectId : "", card.urgent ? "!" : ".", section(card, lane, view)].join("|");
export const sameGroup = (a: Card, b: Card, lane: Lane, view: View) => groupOf(a, lane, view) === groupOf(b, lane, view);

/** Place an end marker only beside a drawn peer. A new group gets a lane highlight alone. */
export function markerAfter(drawn: Card[], dragged: Card, lane: Lane, view: View, before?: string) {
  if (before && drawn.some(card => card.id === before)) return undefined;
  return drawn.findLast(card => sameGroup(card, dragged, lane, view))?.id;
}

function finds(card: Card, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [card.title, card.project, card.status, card.branch, card.provider, card.detail, card.progress, card.keywords]
    .join(" ").toLowerCase();
  return words.every(word => text.includes(word));
}

/** Snoozed threads to show at the foot of To do, soonest to wake first. No count, quick filter or sort order includes them. */
export function sleepers<T extends Card>(cards: T[], view: View, query = ""): T[] {
  const wake = (card: Card) => Date.parse(card.snoozedUntil ?? "");
  return !view.snoozed ? [] : cards
    .filter(card => card.snoozedUntil && (!view.project || card.projectId === view.project) && finds(card, query))
    .sort((a, b) => wake(a) - wake(b) || a.id.localeCompare(b.id));
}

export function arrange<T extends Card>(cards: T[], view: View, query = "", moving?: string) {
  const ranks = new Map(view.order.map((id, index) => [id, index]));
  const result: Record<Lane, T[]> = { todo: [], running: [], review: [], done: [] };
  for (const card of cards) {
    if (view.project && card.projectId !== view.project) continue;
    // An accepted move can change the very status that matched the search.
    if (card.id !== moving && !finds(card, query)) continue;
    result[column(card, view)].push(card);
  }
  for (const lane of lanes) {
    const rank = (card: Card) => view.ranks[card.id] === rankStamp(card, lane) ? ranks.get(card.id) : undefined;
    // In Review, what nobody has seen comes before what has only not been settled yet.
    const unseen = (card: Card) => lane === "review" && (!!card.unread || !!card.wokeAt);
    const when = (card: Card) => card.arrived ?? card.updated;
    // Older threads that Settled loads later are not new, only what came after everything already ranked there.
    const scope = (card: Card) => view.byProject ? card.projectId : "";
    const newest = new Map<string, number>();
    if (lane === "done" && view.sort === "manual") {
      for (const card of result[lane]) {
        if (rank(card) === undefined) continue;
        const key = scope(card);
        newest.set(key, Math.max(newest.get(key) ?? -Infinity, when(card)));
      }
    }
    // Without a rank, these are new arrivals and go above the cards that have one.
    const fresh = (card: Card) => lane === "running" || (lane === "done" && when(card) > (newest.get(scope(card)) ?? -Infinity))
      || unseen(card) || (lane === "review" && !!card.urgent);
    const part = (card: Card) => sectionKeys.indexOf(section(card, lane, view)!);
    result[lane].sort((a, b) => {
      const parts = part(a) - part(b);
      if (parts) return parts;
      if (view.byProject && a.projectId !== b.projectId) {
        return a.project.localeCompare(b.project) || a.projectId.localeCompare(b.projectId);
      }
      if (view.sort === "manual" && !!a.urgent !== !!b.urgent) return a.urgent ? -1 : 1;
      if (view.sort === "manual") {
        const left = rank(a);
        const right = rank(b);
        if (left !== undefined && right !== undefined) return left - right;
        if (left !== undefined) return fresh(b) ? 1 : -1;
        if (right !== undefined) return fresh(a) ? -1 : 1;
      }
      if (view.sort === "title") return a.title.localeCompare(b.title);
      if (view.sort === "oldest") return when(a) - when(b);
      return Number(!!b.urgent) - Number(!!a.urgent) || Number(unseen(b)) - Number(unseen(a))
        || Number(!!b.pinned) - Number(!!a.pinned) || when(b) - when(a) || a.id.localeCompare(b.id);
    });
  }
  return result;
}

// Only replace the slots of visible peers. Hidden projects, other lanes and unloaded
// rows keep their relative order, even during a switch from an automatic sort.
export function move(cards: Card[], view: View, id: string, target: Lane, before?: string, query = ""): View {
  const card = cards.find(c => c.id === id);
  if (!card || id === before) return view;
  const origin = column(card, view);
  if (origin !== target && !holds(card, target)) return view;
  const groups = arrange(cards, view, query, id);
  if (!groups[origin].includes(card)) return view;
  const peers = groups[target].filter(c => sameGroup(c, card, target, view));
  const next = peers.filter(c => c !== card);
  const index = before ? next.findIndex(c => c.id === before) : next.length;
  if (index < 0 || (origin === target && peers.indexOf(card) === index)) return view;
  next.splice(index, 0, card);

  const placements = { ...view.placements };
  // A new position in the same column must neither make a card marked unread stay once it is read, nor
  // forget where a settled card goes back to.
  if (origin !== target) {
    if (target === card.lane) delete placements[id];
    else placements[id] = { lane: target, stamp: stamp(card), ...(card.activity ? { run: card.activity } : {}) };
  }
  const ranks = { ...view.ranks };
  const affected = new Set(next.map(c => c.id));
  for (const peer of next) ranks[peer.id] = rankStamp(peer, target);
  let slot = 0;
  const order = view.order.map(key => affected.has(key) ? next[slot++]!.id : key);
  order.push(...next.slice(slot).map(c => c.id));
  return { ...view, placements, ranks, order, sort: "manual" };
}

/** One move of a card. `slot` is the position chosen for it, before another card or last. */
export type Step = {
  filter?: Filter | null;
  id: string;
  target: Lane;
  move: Move;
  slot?: { before?: string | undefined };
  /** The card's own `settling` when the move began. */
  settling?: string | undefined;
};

/**
 * The card with its moves that T3's record does not show yet. Once that record changes, it alone counts.
 * T3 takes a settle back if work or a request comes first, which then must not stay hidden until its answer.
 */
export function ahead<T extends Card>(card: T, steps: Step[]): T {
  return steps.filter(step => step.id === card.id && step.settling === card.settling && (step.move === "unsettle" || card.settles))
    .reduce((shown, step) => land(shown, step.move), card);
}

/**
 * The moves on their way to T3 after one more, or null if that one has nothing to wait for.
 * It replaces an earlier one of its kind. A move on the board alone only redirects the one that brought the card
 * here, as it must not outlast a refusal of that.
 */
export function enqueue(steps: Step[], card: Card, next: Step): Step[] | null {
  const kind = next.move === "board" ? card.settled ? "settle" : "unsettle" : next.move;
  const earlier = steps.find(step => step.id === card.id && step.move === kind);
  if (next.move !== "board") return [...steps.filter(step => step !== earlier), next];
  return earlier ? steps.map(step => step === earlier ? { ...next, move: kind, settling: earlier.settling } : step) : null;
}

/** The view after a move, given the cards as they are once T3 has done its part. */
export function follow(cards: Card[], view: View, { id, target, move: kind, slot, filter }: Step, query = ""): View {
  const card = cards.find(c => c.id === id);
  // Settling keeps the card's old place for Undo.
  if (!card || (kind === "settle" && !slot)) return view;
  if (!slot && target === card.lane) {
    const { [id]: _, ...placements } = view.placements;
    return { ...view, placements };
  }
  if (filter) cards = cards.filter(c => c.id === id || matches(c, filter));
  const peer = arrange(cards, view, query)[target].find(c => c.id === slot?.before && sameGroup(c, card, target, view));
  return move(cards, view, id, target, peer?.id, query);
}

/**
 * The view to save once T3 has accepted a move. Nothing changes if the card is elsewhere by then, except that a
 * thread un-settled and settled again keeps the place it was given in between, for Undo.
 */
export function accept(cards: Card[], view: View, step: Step, query = ""): View {
  const next = follow(cards, view, step, query);
  const card = cards.find(c => c.id === step.id);
  if (!card || column(card, next) === step.target) return next;
  if (!card.settled || step.move !== "unsettle") return view;
  const { placements } = follow(cards.map(c => c === card ? land(c, step.move) : c), view, step, query);
  return { ...view, placements };
}
