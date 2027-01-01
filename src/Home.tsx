/**
 * Fill the T3 window with either the board or T3's own conversation, never both.
 * Wraps the content of T3's chat layout. While Threadwall is off, that content renders untouched.
 */
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { use, type ReactNode } from "react";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { ThreadwallBoard } from "./Board";
import { ThreadwallViewContext, nextThreadHint, showBoard, useNextThread } from "./Integration";

export function ThreadwallHome({ children }: { children: ReactNode }) {
  const { shown, openId, modalOpen } = use(ThreadwallViewContext);
  const thread = shown === "thread";
  // The content keeps its place in the tree, so turning Threadwall on or off never reloads a conversation.
  return (
    <div className={thread ? "kb-thread" : "contents kb-content"}>
      {thread && <BackToThreadwall inert={modalOpen} />}
      {shown !== "board" && children}
      {/* Electron applies drag regions in document order, so exempt the control after the header. */}
      {thread && <span aria-hidden className="kb-back-guard" />}
      {/* Last, because T3 measures the first page it finds. */}
      {shown !== "off" && <ThreadwallBoard shown={shown === "board"} openId={openId} inert={modalOpen} />}
    </div>
  );
}

function BackToThreadwall({ inert }: { inert: boolean }) {
  const router = useRouter();
  return (
    <div className="kb-back" inert={inert}>
      <SharedTooltipTrigger label="Back to Threadwall (Esc)" side="bottom" render={
        <Button variant="outline" size="sm" aria-label="Back to Threadwall" onClick={() => showBoard(router)} />
      }><ArrowLeft aria-hidden /><span><span className="kb-back-to">Back to </span>Threadwall</span></SharedTooltipTrigger>
      <NextThread />
    </div>
  );
}

/** Keeps its place when nothing waits, so the title never moves and a later request shows up where it is expected. */
function NextThread() {
  const next = useNextThread();
  const waiting = next?.waiting ?? 0;
  const name = (waiting ? `Next thread, ${waiting} waiting` : "No other thread waiting")
    + (next?.narrowed ? " on the filtered board" : "");
  // Not `disabled`, which would drop keyboard focus and the tooltip that explains it.
  return (
    <SharedTooltipTrigger label={waiting ? nextThreadHint(name) : name} side="bottom" render={
      <Button className="kb-onward" variant="outline" size="sm" aria-label={name} aria-disabled={!waiting} onClick={() => next?.open()} />
    }>
      <span className="kb-onward-word">Next</span>
      {waiting > 0 && <span><span className="kb-onward-word">· </span>{waiting > 99 ? "99+" : waiting}</span>}
      <ArrowRight aria-hidden />
    </SharedTooltipTrigger>
  );
}
