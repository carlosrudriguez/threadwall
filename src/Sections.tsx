/**
 * Headings inside a column: Needs you, New and Seen in Review, and Snoozed with its slim rows at the foot of To do.
 * Uses T3's collapsible sidebar heading, wake label and time format. The model decides which cards belong where.
 */
import { AlarmClock } from "lucide-react";
import type { ReactNode } from "react";
import { resolveSidebarRowLayout } from "../components/sidebar/sidebarRowLayout";
import { SnoozeWakeLabel } from "../components/sidebar/SidebarThreadRow";
import { CollapsibleSectionHeader } from "../components/ui/collapsible-section-header";
import { isIndefiniteSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { useClientSettings } from "../hooks/useSettings";
import { useNowMinute } from "../hooks/useNowMinute";
import { formatShortTimestamp } from "../timestampFormat";
import { dayBefore, sections, type Card, type Section } from "./model";
import type { BoardCard } from "./useThreadwall";

type Fold = {
  folded: boolean;
  /** Folds or opens the section. Unset while a search or quick filter holds it open. */
  fold: (() => void) | undefined;
};

/** A slim row keeps the icon, title and pin of T3's row on one line. */
export const snoozedLayout = resolveSidebarRowLayout({
  top: ["projectIcon", "title"], middle: [], bottom: [], keep: [],
  hidden: ["projectName", "environment", "branch", "terminals", "subagents", "pullRequest", "issues", "agents", "time"],
});

/** Only sections that want nothing from anyone can fold, so a request never hides. */
export function ReviewHeading({ part, count, landing, folded, fold }: Fold & {
  part: Section;
  count: number;
  /** A card held over the column would go into this folded section. */
  landing: boolean;
}) {
  return <Heading name={sections[part]} count={count} folded={folded} fold={part === "seen" ? fold : undefined}
    tone={landing ? "accent" : part === "seen" ? "muted" : "emphasized"} />;
}

export function SnoozedSection({ cards, folded, fold, children }: Fold & {
  /** All of them, the next to wake first. */
  cards: BoardCard[];
  /** The rows drawn so far. */
  children: ReactNode;
}) {
  if (!cards.length) return null;
  const next = cards[0]!.snoozedUntil!;
  return <>
    <Heading name="Snoozed" count={cards.length} folded={folded} fold={fold} tone="muted"
      next={isIndefiniteSnooze(next) ? undefined : <NextWake until={next} />} />
    {!folded && children}
  </>;
}

/** Folded, it says how many cards are out of sight, and with `next` when that changes. */
function Heading({ name, count, folded, fold, tone, next }: Fold & {
  name: string; count: number; tone: "muted" | "emphasized" | "accent"; next?: ReactNode;
}) {
  const note = folded ? <span className="kb-hidden">{count} hidden{next && <> · {next}</>}</span> : undefined;
  return (
    <div className="kb-section" role="presentation">
      <CollapsibleSectionHeader tone={tone} accessory={note} {...(fold ? { expanded: !folded, onClick: fold } : {})}>
        {name} <span className="kb-count">{count}</span>
      </CollapsibleSectionHeader>
    </div>
  );
}

/** "14:32" in the format chosen in T3, after its day unless that is today. */
function useWakeTime(until: string) {
  const format = useClientSettings(settings => settings.timestampFormat);
  const now = Date.parse(`${useNowMinute()}:00.000Z`);
  const day = dayBefore(Date.parse(until), now);
  const time = formatShortTimestamp(until, format);
  return { at: day + time, sentence: (day || "at ") + time };
}

function NextWake({ until }: { until: string }) {
  return <span>next {useWakeTime(until).sentence}</span>;
}

/** The time left, beside an alarm clock as in T3's sidebar. */
export function WakeClock({ until }: { until: string }) {
  return <span className="kb-clock"><AlarmClock size={12} aria-hidden /><SnoozeWakeLabel snoozedUntil={until} /></span>;
}

/** Project, what ends the snooze and T3's own status, if it reports one. */
export function WakeNote({ until, wakes, project, status }: {
  until: string; wakes: Card["wakes"]; project: string; status: string | null;
}) {
  const { at, sentence } = useWakeTime(until);
  const end = isIndefiniteSnooze(until) ? "until you wake it"
    : wakes === "resume" ? "resumes " + sentence
    : wakes === "review" ? "back to Review " + sentence
    : "until " + at;
  return <p className="kb-wake"><span dir="auto">{project}</span><span>{end}</span>{status && <span>{status}</span>}</p>;
}
