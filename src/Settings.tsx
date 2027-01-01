/**
 * Threadwall's own page in Settings: its main switch, and the parts of the board that can be turned off.
 * Depends on T3's settings rows and search entries, the enabled preference and the saved board view.
 * Kept apart from Integration, so startup skips settings code.
 */
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";

import { SettingResetButton, SettingsPageContainer, SettingsRow, SettingsSection } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { subscribeLocalStorageKey, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { DEFAULT_THREADWALL_ENABLED, saveThreadwallEnabled, useThreadwallEnabled } from "./Integration";
import { defaults, loadView, VIEW_KEY } from "./model";

type Part = "sections" | "snoozed" | "usage" | "map";

const watchView = (changed: () => void) => subscribeLocalStorageKey(VIEW_KEY, changed);

/** Saves one choice beside the rest of the view, which the open board then reads again. Returns false if refused. */
function savePart(part: Part, next: boolean) {
  writeLocalStorageValue<unknown, unknown>(VIEW_KEY, { ...loadView(), [part]: next }, null, Schema.Unknown);
  return loadView()[part] === next;
}

export function ThreadwallSettings() {
  const gt = useGT();
  const enabled = useThreadwallEnabled();
  return (
    <SettingsPageContainer>
      <SettingsSection title={gt`Threadwall`}>
        <SwitchRow id="threadwall" checked={enabled} fallback={DEFAULT_THREADWALL_ENABLED} save={saveThreadwallEnabled}>
          <T>
            Use the board as your home screen. Threadwall is unofficial and is not affiliated with, endorsed by or
            maintained by T3 Tools, Inc.
          </T>
        </SwitchRow>
      </SettingsSection>
      <SettingsSection title={gt`Board`} description={<T>Saved on this device.</T>}>
        <PartRow id="threadwall-sections" part="sections">
          <T>Group Review under Needs you, New and Seen. Seen can be folded.</T>
        </PartRow>
        <PartRow id="threadwall-snoozed" part="snoozed">
          <T>List snoozed threads below To do, with the time left until each one returns.</T>
        </PartRow>
        <PartRow id="threadwall-usage" part="usage">
          <T>Show what is left of each provider’s limits beside New thread.</T>
        </PartRow>
        <PartRow id="threadwall-map" part="map">
          <T>Show an orchestrator’s threads as a map, with an Orchestrator option in the prompt box.</T>
        </PartRow>
      </SettingsSection>
    </SettingsPageContainer>
  );
}

function PartRow({ id, part, children }: { id: `threadwall-${Part}`; part: Part; children: ReactNode }) {
  const checked = useSyncExternalStore(watchView, () => loadView()[part]);
  return <SwitchRow id={id} checked={checked} fallback={defaults[part]} save={next => savePart(part, next)}>{children}</SwitchRow>;
}

/** A switch that keeps its old state, and says so, when the device refuses the change. */
function SwitchRow({ id, checked, fallback, save, children }: {
  id: "threadwall" | `threadwall-${Part}`;
  checked: boolean;
  fallback: boolean;
  save: (next: boolean) => boolean;
  children: ReactNode;
}) {
  const gt = useGT();
  const row = useSearchableSetting()(id);
  const [failed, setFailed] = useState(false);
  const change = (next: boolean) => setFailed(!save(next));
  return (
    <SettingsRow
      {...row}
      devicePreference
      description={failed
        ? <span role="alert"><T>Could not save this change. Check device storage and try again.</T></span>
        : children}
      resetAction={checked !== fallback
        ? <SettingResetButton ariaLabel={gt`Reset ${{ title: row.title }} to default`} onClick={() => change(fallback)} />
        : null}
      control={<Switch checked={checked} onCheckedChange={change} aria-label={row.title} />}
    />
  );
}
