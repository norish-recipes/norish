"use client";

import { useState } from "react";
import { SettingRow } from "@/components/settings/setting-row";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { usePending } from "@/hooks/use-pending";
import { Label, ListBox, Select, Separator } from "@heroui/react";
import { useTranslations } from "next-intl";

import type {
  AIConfig,
  AutomaticEnrichmentConfig,
  CuisineStrategy,
  TagStrategy,
} from "@norish/config/zod/server-config";
import {
  DEFAULT_AUTOMATIC_ENRICHMENT,
  DEFAULT_CUISINE_STRATEGY,
  DEFAULT_TAG_STRATEGY,
  ServerConfigKeys,
} from "@norish/config/zod/server-config";
import { useAdminConfig, useAIConfigMutations } from "@norish/shared-react/admin";

import { useReportDirty } from "../../hooks/use-report-dirty";
import { KindsSelect } from "../kinds-select";
import BulkEnrichmentForm from "./bulk-enrichment-form";

const TAG_STRATEGY_OPTIONS: TagStrategy[] = ["predefined", "predefined_db", "freeform"];
const CUISINE_STRATEGY_OPTIONS: CuisineStrategy[] = ["existing", "extend"];

/** One switch per Recipe Enrichment kind, in the order the docs describe them. */
const AUTOMATIC_ENRICHMENT_KEYS = [
  "autoTagging",
  "allergyDetection",
  "autoCategorization",
  "nutritionEstimation",
  "recipeProvenance",
  "ingredientLinking",
  "imageGeneration",
] as const satisfies readonly (keyof AutomaticEnrichmentConfig)[];

/** The fields this form owns: another section's save to the same block leaves its edits alone. */
function detailsOf(ai: AIConfig | undefined) {
  return {
    tagStrategy: ai?.tagStrategy ?? DEFAULT_TAG_STRATEGY,
    cuisineStrategy: ai?.cuisineStrategy ?? DEFAULT_CUISINE_STRATEGY,
    automaticEnrichment: ai?.automaticEnrichment ?? DEFAULT_AUTOMATIC_ENRICHMENT,
  };
}

// One object, so a read that has not answered does not look like a change on every render.
const UNREAD = detailsOf(undefined);

export default function RecipeDetailsForm({
  onDirtyChange,
}: {
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const t = useTranslations("settings.admin.aiConfig");
  const tActions = useTranslations("common.actions");
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const stored = useAdminConfig(ServerConfigKeys.AI_CONFIG, detailsOf) ?? UNREAD;
  const { save: updateAIConfig } = useAIConfigMutations();
  const [tagStrategy, setTagStrategy] = useState<TagStrategy>(stored.tagStrategy);
  const [cuisineStrategy, setCuisineStrategy] = useState<CuisineStrategy>(stored.cuisineStrategy);
  const [automaticEnrichment, setAutomaticEnrichment] = useState<AutomaticEnrichmentConfig>(
    stored.automaticEnrichment
  );
  const [prevStored, setPrevStored] = useState(stored);
  const [saving, whileSaving] = usePending();

  if (stored !== prevStored) {
    setPrevStored(stored);
    setTagStrategy(stored.tagStrategy);
    setCuisineStrategy(stored.cuisineStrategy);
    setAutomaticEnrichment(stored.automaticEnrichment);
  }

  const enabled = aiConfig?.enabled ?? false;
  const hasChanges =
    !!aiConfig &&
    (tagStrategy !== stored.tagStrategy ||
      cuisineStrategy !== stored.cuisineStrategy ||
      AUTOMATIC_ENRICHMENT_KEYS.some(
        (key) => automaticEnrichment[key] !== stored.automaticEnrichment[key]
      ));

  useReportDirty(hasChanges, onDirtyChange);

  // The picker rebuilds the whole record from this list, so a kind missing from
  // AUTOMATIC_ENRICHMENT_KEYS would be reset on any other kind's toggle.
  const selectedEnrichmentKinds = AUTOMATIC_ENRICHMENT_KEYS.filter(
    (key) => automaticEnrichment[key]
  );
  const handleEnrichmentKindsChange = (chosen: (keyof AutomaticEnrichmentConfig)[]) => {
    const selected = new Set(chosen);

    setAutomaticEnrichment(
      Object.fromEntries(
        AUTOMATIC_ENRICHMENT_KEYS.map((key) => [key, selected.has(key)])
      ) as AutomaticEnrichmentConfig
    );
  };
  const handleSave = async () => {
    if (!aiConfig) return;
    await whileSaving(() =>
      updateAIConfig({ ...aiConfig, tagStrategy, cuisineStrategy, automaticEnrichment })
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <SettingRow
        description={t("automaticEnrichmentDescription")}
        title={t("automaticEnrichment")}
      >
        <KindsSelect
          isDisabled={!enabled}
          label={t("automaticEnrichment")}
          options={AUTOMATIC_ENRICHMENT_KEYS.map((key) => ({
            id: key,
            label: t(`automaticEnrichmentKinds.${key}`),
            description: t(`automaticEnrichmentKinds.${key}Description`),
          }))}
          placeholder={t("automaticEnrichmentPlaceholder")}
          value={selectedEnrichmentKinds}
          onChange={handleEnrichmentKindsChange}
        />
      </SettingRow>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Select
          isDisabled={!enabled}
          placeholder={t("tagStrategy")}
          value={tagStrategy}
          variant="secondary"
          onChange={(selected) => {
            if (typeof selected === "string") {
              setTagStrategy(selected as TagStrategy);
            }
          }}
        >
          <Label>{t("tagStrategy")}</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <span className="text-muted px-1 text-xs">{t("tagStrategyDescription")}</span>
          <Select.Popover>
            <ListBox>
              {TAG_STRATEGY_OPTIONS.map((option) => {
                const label =
                  option === "predefined_db"
                    ? t("tagStrategies.predefinedDb")
                    : t(`tagStrategies.${option}` as Parameters<typeof t>[0]);

                return (
                  <ListBox.Item key={option} id={option} textValue={label}>
                    {label}
                  </ListBox.Item>
                );
              })}
            </ListBox>
          </Select.Popover>
        </Select>

        <Select
          isDisabled={!enabled}
          placeholder={t("cuisineStrategy")}
          value={cuisineStrategy}
          variant="secondary"
          onChange={(selected) => {
            if (typeof selected === "string") {
              setCuisineStrategy(selected as CuisineStrategy);
            }
          }}
        >
          <Label>{t("cuisineStrategy")}</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <span className="text-muted px-1 text-xs">{t("cuisineStrategyDescription")}</span>
          <Select.Popover>
            <ListBox>
              {CUISINE_STRATEGY_OPTIONS.map((option) => {
                const label = t(`cuisineStrategies.${option}`);

                return (
                  <ListBox.Item key={option} id={option} textValue={label}>
                    {label}
                  </ListBox.Item>
                );
              })}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>

      <ActionButtonGroup className="pt-2">
        <ActionButton
          action="save"
          isDisabled={!hasChanges}
          isPending={saving}
          onPress={handleSave}
        >
          {tActions("save")}
        </ActionButton>
      </ActionButtonGroup>

      <Separator />
      <BulkEnrichmentForm />
    </div>
  );
}
