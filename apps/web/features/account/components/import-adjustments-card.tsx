"use client";

import { SwitchRow } from "@/components/settings/setting-row";
import { SettingsCard } from "@/components/settings/settings-card";
import SettingsSwitch from "@/components/settings/settings-switch";
import { WrenchScrewdriverIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";

import {
  usePermissions,
  usePreferencesMutation,
  useProfileQuery,
} from "@norish/shared-react/reader";
import {
  getImportAdjustments,
  getMeasurementSystemPreference,
} from "@norish/shared/lib/user-preferences";

/**
 * Import Adjustments: what an import does to a recipe before it is saved.
 * They follow the account, since the server applies them to every import.
 * The wording ones need AI; unit conversion needs a measurement system.
 */
export default function ImportAdjustmentsCard() {
  const t = useTranslations("settings.user.preferences.importAdjustments");
  const { user } = useProfileQuery();
  const { updatePreferences, isUpdatingPreferences } = usePreferencesMutation();
  const isAIEnabled = usePermissions((p) => p.isAIEnabled);
  const adjustments = getImportAdjustments(user?.preferences);
  const hasMeasurementSystem = getMeasurementSystemPreference(user) !== "off";

  return (
    <SettingsCard
      contentClassName="gap-6"
      description={t("description")}
      icon={WrenchScrewdriverIcon}
      title={t("title")}
    >
      {isAIEnabled ? (
        <>
          <SwitchRow description={t("simplifyTitle.description")} title={t("simplifyTitle.title")}>
            <SettingsSwitch
              aria-label={t("simplifyTitle.title")}
              data-testid="import-adjustments-simplify-title"
              isDisabled={isUpdatingPreferences}
              isSelected={adjustments.simplifyTitle}
              onValueChange={(simplifyImportedTitles) =>
                void updatePreferences({ simplifyImportedTitles })
              }
            />
          </SwitchRow>
          <SwitchRow description={t("translate.description")} title={t("translate.title")}>
            <SettingsSwitch
              aria-label={t("translate.title")}
              data-testid="import-adjustments-translate"
              isDisabled={isUpdatingPreferences}
              isSelected={adjustments.translate}
              onValueChange={(translateImports) => void updatePreferences({ translateImports })}
            />
          </SwitchRow>
        </>
      ) : null}
      <SwitchRow
        description={
          hasMeasurementSystem ? t("convertUnits.description") : t("convertUnits.needsSystem")
        }
        title={t("convertUnits.title")}
      >
        <SettingsSwitch
          aria-label={t("convertUnits.title")}
          data-testid="import-adjustments-convert-units"
          isDisabled={isUpdatingPreferences || !hasMeasurementSystem}
          isSelected={hasMeasurementSystem && adjustments.convertUnits}
          onValueChange={(convertImportedUnits) => void updatePreferences({ convertImportedUnits })}
        />
      </SwitchRow>
    </SettingsCard>
  );
}
