/**
 * The Orchestrator option in T3's prompt box, and the Route plan chip in a message that carried its instructions.
 * Depends on T3's composer controls, tooltip and chip, and on the marks kept in orchestrators.ts.
 */
import { Route } from "lucide-react";

import { ComposerControl, ComposerControlIcon, type ComposerControlSize } from "../components/chat/ComposerControl";
import { ContextChipShell } from "../components/contextChipParts";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { toastManager } from "../components/ui/toast";
import { setPromptMark, usePromptMark, type PromptBox } from "./orchestrators";

/** Says that the device refused to keep a choice, which then stays as it was. */
export const sayRefused = (title: string) => toastManager.add({
  type: "error", title, description: "Could not save this change. Check device storage and try again.",
});

export function OrchestratorToggle({ size, multiple, draftId, threadRef }: PromptBox & { size: ComposerControlSize; multiple: boolean }) {
  const box = { draftId, threadRef };
  const mark = usePromptMark(box);
  const on = !!mark && !multiple;
  const hint = multiple ? "Choose one model to use Orchestrator"
    : !mark ? "Ask this agent to keep a plan of the threads it starts, for Threadwall’s map"
    : mark.told ? "This agent has been asked to keep a route plan"
    : "The Route plan goes with your next message. Once there is a plan, you can cancel that on the map";
  const change = () => {
    if (multiple || setPromptMark(box, !on)) return;
    sayRefused(on ? "Could not turn off Orchestrator" : "Could not turn on Orchestrator");
  };
  // Not `disabled`, which would also take away the tooltip that explains it.
  return (
    <SharedTooltipTrigger label={hint} side="top" render={
      <ComposerControl className="kb-orchestrate" size={size} aria-label="Orchestrator" aria-pressed={on}
        aria-disabled={multiple || undefined} onClick={change} />
    }>
      <ComposerControlIcon icon={Route} size={size} {...(on && { className: "text-current" })} />
      {/* Themes colour the label itself. While on, it takes the button's colour instead, as the icon does. */}
      <span data-composer-control-label className={on ? "text-inherit!" : undefined}>Orchestrator</span>
    </SharedTooltipTrigger>
  );
}

export const RoutePlanChip = ({ label }: { label: string }) => (
  <ContextChipShell icon={<Route aria-hidden />} label={label}
    tooltip="Asked the agent to keep a plan of its threads, so Threadwall can draw the map." />
);
