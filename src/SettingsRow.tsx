/**
 * The Threadwall switch in Settings > General, apart from Integration so startup skips settings code.
 * Depends on T3's settings row, settings search entry "threadwall" and the enabled preference.
 */
import { useState } from "react";
import { T, useGT } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { DEFAULT_THREADWALL_ENABLED, saveThreadwallEnabled, useThreadwallEnabled } from "./Integration";

export function ThreadwallSettingsRow() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const enabled = useThreadwallEnabled();
  const [failed, setFailed] = useState(false);
  const save = (next: boolean) => setFailed(!saveThreadwallEnabled(next));
  return (
    <SettingsRow
      {...setting("threadwall")}
      devicePreference
      description={failed
        ? <span role="alert"><T>Could not save this change. Check device storage and try again.</T></span>
        : <T>Use the Threadwall board as the home screen. Off restores T3’s own home. Saved on this device.</T>}
      resetAction={
        enabled !== DEFAULT_THREADWALL_ENABLED ? (
          <SettingResetButton
            ariaLabel={gt`Reset Threadwall to default`}
            onClick={() => save(DEFAULT_THREADWALL_ENABLED)}
          />
        ) : null
      }
      control={
        <Switch
          checked={enabled}
          onCheckedChange={save}
          aria-label={gt`Threadwall`}
        />
      }
    />
  );
}
