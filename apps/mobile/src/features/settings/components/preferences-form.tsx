import React from "react";
import { Checkmark } from "@/components/checkmark";
import { Switch } from "@/components/switch";
import { useMobileLocaleSettings } from "@/lib/i18n/mobile-i18n-context";
import { useText } from "@/lib/i18n/use-text";

import { useTimersEnabledQuery } from "@norish/shared-react/config";
import {
  measurementChoices,
  offeredHiddenItems,
  shownMeasurement,
  useDevicePreference,
  usePermissions,
  usePreferencesMutation,
  useProfileQuery,
} from "@norish/shared-react/reader";
import {
  RECIPE_PAGE_COLORS,
  TODAY_SECTION_VISIBILITIES,
  UNIT_STYLES,
} from "@norish/shared/contracts/zod/device-preferences";
import { AFTER_PLANNING_CHOICES } from "@norish/shared/contracts/zod/user";
import {
  getAfterPlanningPreference,
  getImportAdjustments,
  getMeasurementSystemPreference,
} from "@norish/shared/lib/user-preferences";

import { toggledHiddenItems } from "../utils/preferences-rules";
import { settingsWrite } from "../utils/settings-write";
import { ChoiceRow } from "./choice-row";
import { SettingsGroup } from "./settings-group";
import { SettingsRow } from "./settings-row";

/** Preferences: the choices that follow the account, those of the phone Device Kind, and its Hidden Items. */
export function PreferencesForm() {
  const { user } = useProfileQuery();
  const { updatePreferences, isUpdatingPreferences } = usePreferencesMutation();
  const { globalEnabled } = useTimersEnabledQuery();
  const isAIEnabled = usePermissions((permissions) => permissions.isAIEnabled);
  const { locale, options, setLocale } = useMobileLocaleSettings();
  const [today, setToday] = useDevicePreference("todaySectionVisibility");
  const [pageColor, setPageColor] = useDevicePreference("recipePageColor");
  const [unitStyle, setUnitStyle] = useDevicePreference("unitStyle");
  const [hidden, setHidden] = useDevicePreference("hiddenItems");
  const text = useText();
  const offered = offeredHiddenItems(globalEnabled);
  const adjustments = getImportAdjustments(user?.preferences);
  const hasMeasurementSystem = getMeasurementSystemPreference(user) !== "off";
  const IMPORT = "settings.user.preferences.importAdjustments";

  return (
    <>
      <SettingsGroup title={text("settings.mobile.accountGroup")}>
        <ChoiceRow
          optionLabel={(code) => options.find((option) => option.code === code)?.name ?? code}
          options={options.map((option) => option.code)}
          saving={isUpdatingPreferences}
          testID="settings-preferences-language"
          title={text("settings.user.preferences.language.title")}
          value={locale}
          onChange={settingsWrite((code: string) => setLocale(code))}
        />
        <ChoiceRow
          optionLabel={(choice) =>
            text(`settings.user.preferences.afterPlanning.options.${choice}`)
          }
          options={AFTER_PLANNING_CHOICES}
          saving={isUpdatingPreferences}
          testID="settings-preferences-after-planning"
          title={text("settings.user.preferences.afterPlanning.title")}
          value={getAfterPlanningPreference(user)}
          onChange={settingsWrite((afterPlanning) => void updatePreferences({ afterPlanning }))}
        />
        <ChoiceRow
          optionLabel={(choice) => text(`settings.user.preferences.measurements.options.${choice}`)}
          options={measurementChoices(isAIEnabled)}
          saving={isUpdatingPreferences}
          testID="settings-preferences-measurements"
          title={text("settings.user.preferences.measurements.title")}
          value={shownMeasurement(getMeasurementSystemPreference(user), isAIEnabled)}
          onChange={settingsWrite(
            (measurementSystem) => void updatePreferences({ measurementSystem })
          )}
        />
      </SettingsGroup>
      {/* Import Adjustments follow the account: the server applies them to every import. */}
      <SettingsGroup title={text(`${IMPORT}.title`)}>
        {isAIEnabled ? (
          <>
            <SettingsRow
              subtitle={text(`${IMPORT}.simplifyTitle.description`)}
              testID="settings-import-simplify-title"
              title={text(`${IMPORT}.simplifyTitle.title`)}
              trailing={
                <Switch
                  accessibilityLabel={text(`${IMPORT}.simplifyTitle.title`)}
                  disabled={isUpdatingPreferences}
                  isSelected={adjustments.simplifyTitle}
                  testID="settings-import-simplify-title-switch"
                  onSelectedChange={settingsWrite(
                    (simplifyImportedTitles: boolean) =>
                      void updatePreferences({ simplifyImportedTitles })
                  )}
                />
              }
            />
            <SettingsRow
              subtitle={text(`${IMPORT}.translate.description`)}
              testID="settings-import-translate"
              title={text(`${IMPORT}.translate.title`)}
              trailing={
                <Switch
                  accessibilityLabel={text(`${IMPORT}.translate.title`)}
                  disabled={isUpdatingPreferences}
                  isSelected={adjustments.translate}
                  testID="settings-import-translate-switch"
                  onSelectedChange={settingsWrite(
                    (translateImports: boolean) => void updatePreferences({ translateImports })
                  )}
                />
              }
            />
          </>
        ) : null}
        <SettingsRow
          subtitle={text(
            hasMeasurementSystem
              ? `${IMPORT}.convertUnits.description`
              : `${IMPORT}.convertUnits.needsSystem`
          )}
          testID="settings-import-convert-units"
          title={text(`${IMPORT}.convertUnits.title`)}
          trailing={
            <Switch
              accessibilityLabel={text(`${IMPORT}.convertUnits.title`)}
              disabled={isUpdatingPreferences || !hasMeasurementSystem}
              isSelected={hasMeasurementSystem && adjustments.convertUnits}
              testID="settings-import-convert-units-switch"
              onSelectedChange={settingsWrite(
                (convertImportedUnits: boolean) => void updatePreferences({ convertImportedUnits })
              )}
            />
          }
        />
      </SettingsGroup>
      <SettingsGroup title={text("settings.mobile.phonesGroup")}>
        <ChoiceRow
          optionLabel={(choice) => text(`settings.user.preferences.todaySection.options.${choice}`)}
          options={TODAY_SECTION_VISIBILITIES}
          testID="settings-preferences-today"
          title={text("settings.user.preferences.todaySection.title")}
          value={today}
          onChange={settingsWrite(setToday)}
        />
        <ChoiceRow
          optionLabel={(choice) =>
            text(`settings.user.preferences.recipePageColor.options.${choice}`)
          }
          options={RECIPE_PAGE_COLORS}
          testID="settings-preferences-page-color"
          title={text("settings.user.preferences.recipePageColor.title")}
          value={pageColor}
          onChange={settingsWrite(setPageColor)}
        />
        <ChoiceRow
          optionLabel={(choice) => text(`settings.user.preferences.unitStyle.options.${choice}`)}
          options={UNIT_STYLES}
          testID="settings-preferences-units"
          title={text("settings.user.preferences.unitStyle.title")}
          value={unitStyle}
          onChange={settingsWrite(setUnitStyle)}
        />
      </SettingsGroup>
      <SettingsGroup title={text("settings.user.preferences.hidden.title")}>
        {offered.map((item) => (
          <SettingsRow
            key={item}
            write
            testID={`settings-preferences-hidden-${item}`}
            title={text(`settings.user.preferences.hidden.options.${item}`)}
            trailing={hidden.includes(item) ? <Checkmark /> : null}
            onPress={settingsWrite(() =>
              setHidden((stored) => toggledHiddenItems(stored, offered, item))
            )}
          />
        ))}
      </SettingsGroup>
    </>
  );
}
