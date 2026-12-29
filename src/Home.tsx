/**
 * Fill the T3 window with either the board or T3's own conversation, never both.
 * Wraps the content of T3's chat layout. While Threadwall is off, that content renders untouched.
 */
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { use, type ReactNode } from "react";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { ThreadwallBoard } from "./Board";
import { ThreadwallViewContext, showBoard } from "./Integration";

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
    </div>
  );
}
