/**
 * Show the smallest applicable allowance for each provider in To do, Working or Review.
 * T3 supplies the per-environment provider snapshots, icons, popup and server-adjusted clock.
 */
import { useAtomValue } from "@effect/atom-react";
import { secondTick, toServerClock } from "@t3tools/client-runtime/clock";
import { providerInstanceInitials } from "@t3tools/client-runtime/state/provider-instance-display";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { planUsageWindows, remainingPercent, windowLimitsModel } from "@t3tools/shared/usageLimits";
import { useState, useSyncExternalStore } from "react";
import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../components/ui/popover";
import { useOwnerWindow } from "../lib/ownerWindow";
import { visibleClock } from "../lib/visibleClock";
import { environmentPresentations } from "../state/presentation";
import { column, duration, type View } from "./model";
import type { BoardCard, CardProvider } from "./useThreadwall";

type Active = Omit<CardProvider, "model"> & { models: Set<string> };

function activeProviders(cards: readonly BoardCard[], view: View) {
  const active = new Map<string, Active>();
  for (const card of cards) {
    if (!card.usage || (view.project && card.projectId !== view.project) || column(card, view) === "done") continue;
    const { model, ...provider } = card.usage;
    const key = JSON.stringify([provider.environment, provider.instance]);
    const previous = active.get(key);
    if (previous) previous.models.add(model);
    else active.set(key, { ...provider, models: new Set([model]) });
  }
  return active;
}

/** Avoid applying another model's quota or a fallback spending cap to a selected model. */
function applies(window: ServerProviderUsageWindow, provider: ServerProvider, model: string) {
  if (window.modelIds && !window.modelIds.includes(model)) return false;
  if (window.providerIds && !window.providerIds.includes(model.split("/")[0] ?? "")) return false;
  switch (provider.driver) {
    case "claudeAgent": return windowLimitsModel(window, model);
    case "opencode": return !window.id.startsWith("go_") || model.startsWith("opencode-go/");
    case "antigravity": {
      const slug = provider.models.find(m => m.aliases?.includes(model))?.slug ?? model;
      if (window.id.startsWith("gemini-")) return slug.startsWith("gemini-");
      if (window.id.startsWith("3p-")) return /^(claude|gpt)-/.test(slug);
      return true;
    }
    case "cursor":
      if (window.id === "autoPercentUsed") return /^(auto|default|grok|composer)/.test(model);
      return true;
    default: return true;
  }
}

function allowances(provider: ServerProvider | undefined, models: Set<string>) {
  const limits = provider?.usageLimits;
  if (!provider || !limits || limits.needsUsageAccess || limits.unavailable) return [];
  const applicable = planUsageWindows(provider.driver, limits.windows)
    .filter(w => [...models].some(model => applies(w, provider, model)));
  const rolling = applicable.filter(w => w.kind === "session" || w.kind === "weekly");
  return rolling.length ? rolling : applicable;
}

function tone(left: number) {
  return left <= 10 ? "critical" : left <= 25 ? "warning" : "normal";
}

function Ring({ left }: { left: number | undefined }) {
  return (
    <svg className="kb-ring" viewBox="0 0 36 36" fill="none" strokeWidth="2.5" aria-hidden>
      <circle cx="18" cy="18" r="15" pathLength="100" className="kb-track"
        strokeDasharray={left === undefined ? "2 3" : undefined} />
      {left !== undefined && <circle cx="18" cy="18" r="15" pathLength="100" transform="rotate(-90 18 18)"
        data-allowance={tone(left)} stroke="currentColor" strokeLinecap={left === 0 ? "butt" : "round"}
        strokeDasharray={left === 0 ? "1 1" : left + " 100"} strokeWidth={left === 0 ? 1.2 : undefined} />}
    </svg>
  );
}

function Limit({ window, now }: { window: ServerProviderUsageWindow; now: number }) {
  const left = remainingPercent(window);
  const reset = window.resetsAt && duration(now, Date.parse(window.resetsAt));
  return (
    <div className="space-y-1" data-allowance={tone(left)}>
      <div className="flex justify-between gap-3">
        <span className="text-popover-foreground break-words">{window.label}</span>
        <strong className="shrink-0">{left}% left</strong>
      </div>
      <svg className="block h-1 w-full rounded-full" aria-hidden>
        <rect className="kb-track" width="100%" height="100%" />
        <rect width={left + "%"} height="100%" fill="currentColor" />
      </svg>
      {reset && <div className="text-muted-foreground">Resets in {reset}</div>}
    </div>
  );
}

function Usage({ active, windows, open, setOpen }: {
  active: Active;
  windows: readonly ServerProviderUsageWindow[];
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const { environment, label, entry } = active;
  const clock = visibleClock(secondTick, useOwnerWindow());
  const now = toServerClock(environment, useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot));
  // A reset is not a fresh reading. Wait for T3 to report the new balance.
  const pending = windows.some(w => w.resetsAt && Date.parse(w.resetsAt) <= now);
  const left = windows.length && !pending ? Math.min(...windows.map(remainingPercent)) : undefined;
  const unavailable = pending ? "Waiting for updated limits" : "Usage unavailable";
  const displayName = entry?.displayName ?? active.instance;
  const name = label ? displayName + " · " + label : displayName;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Let T3 finish moving focus through its guards before it dismisses the popup. */}
      <PopoverTrigger openOnHover delay={160} className="kb-provider"
        aria-label={name + ", " + (left === undefined ? unavailable : left + "% left")}
        onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}>
        <Ring left={left} />
        {entry ? <ProviderInstanceIcon driverKind={entry.driverKind} displayName={displayName}
          accentColor={entry.accentColor} acpRegistryAgentId={entry.acpRegistryAgentId}
          acpRegistryIconUrl={entry.acpRegistryIconUrl} iconClassName="size-4" /> :
          <span className="text-xs">{providerInstanceInitials(displayName)}</span>}
      </PopoverTrigger>
      <PopoverPopup width="sm" initialFocus={false} finalFocus={false}>
        <div className="kb-limits space-y-3 text-xs tabular-nums">
          <PopoverTitle className="border-b pb-2 break-words">{name}</PopoverTitle>
          {left === undefined ? <div>{unavailable}</div> :
            windows.map(w => <Limit key={w.id} window={w} now={now} />)}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function ProviderUsage({ cards, view }: { cards: readonly BoardCard[]; view: View }) {
  const providers = useAtomValue(environmentPresentations.providersByEnvironmentAtom);
  const active = activeProviders(cards, view);
  const [opened, select] = useState<string | null>(null);
  if (opened !== null && !active.has(opened)) select(null);
  if (!active.size) return null;
  return (
    <div className="kb-usage" role="group" aria-label="Active provider usage">
      {[...active].map(([key, item]) => {
        const provider = providers.get(item.environment)?.find(p => p.instanceId === item.instance);
        // A late close from the previous trigger must not dismiss its neighbour.
        return <Usage key={key} active={item} windows={allowances(provider, item.models)}
          open={opened === key} setOpen={open => select(current => open ? key : current === key ? null : current)} />;
      })}
    </div>
  );
}
