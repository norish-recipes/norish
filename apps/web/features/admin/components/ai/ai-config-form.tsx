"use client";

import { useState } from "react";
import { SwitchRow } from "@/components/settings/setting-row";
import SettingsSwitch from "@/components/settings/settings-switch";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { Note } from "@/components/shared/note";
import SecretInput from "@/components/shared/secret-input";
import { usePending } from "@/hooks/use-pending";
import { Description, Input, Label, Slider, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { AIConfig } from "@norish/config/zod/server-config";
import type { WriteResult } from "@norish/shared-react/admin";
import {
  aiProviderNeedsEndpoint,
  DEFAULT_AI_TIMEOUT_MS,
  missingAISetting,
  ServerConfigKeys,
} from "@norish/config/zod/server-config";
import {
  useAdminConfig,
  useAIConfigMutations,
  useAvailableModelsQuery,
  useConfigSecret,
} from "@norish/shared-react/admin";

import type { ModelOption } from "./model-picker";
import { useReportDirty } from "../../hooks/use-report-dirty";
import { ConnectionTestResult } from "../connection-test-result";
import { AdvancedDisclosure } from "./advanced-disclosure";
import { ModelPicker } from "./model-picker";
import { ProviderSelect } from "./provider-select";

interface AIConfigFormProps {
  onDirtyChange?: (isDirty: boolean) => void;
}
const PROVIDER_OPTIONS: Array<AIConfig["provider"]> = [
  "openai",
  "azure",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "perplexity",
  "groq",
  "ollama",
  "lm-studio",
  "generic-openai",
];

/** The fields this form owns: another section's save to the same block leaves its edits alone. */
function connectionOf(ai: AIConfig | undefined) {
  return {
    enabled: ai?.enabled ?? false,
    provider: ai?.provider ?? "openai",
    endpoint: ai?.endpoint ?? "",
    model: ai?.model ?? "",
    visionModel: ai?.visionModel ?? "",
    temperature: ai?.temperature ?? 0,
    maxTokens: ai?.maxTokens ?? 10000,
    timeoutMs: ai?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS,
  };
}
type Connection = ReturnType<typeof connectionOf>;
// One object, so a read that has not answered does not look like a change on every render.
const UNREAD = connectionOf(undefined);

export default function AIConfigForm({ onDirtyChange }: AIConfigFormProps) {
  const t = useTranslations("settings.admin.aiConfig");
  const tActions = useTranslations("common.actions");
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const { save: updateAIConfig, test: testAIEndpoint } = useAIConfigMutations();
  const fetchConfigSecret = useConfigSecret();
  const stored = useAdminConfig(ServerConfigKeys.AI_CONFIG, connectionOf) ?? UNREAD;
  const [draft, setDraft] = useState(stored);
  const [prevStored, setPrevStored] = useState(stored);
  const [apiKey, setApiKey] = useState("");

  if (stored !== prevStored) {
    setPrevStored(stored);
    setDraft(stored);
  }

  const { enabled, provider, endpoint, model, visionModel, temperature, maxTokens, timeoutMs } =
    draft;
  const change = (next: Partial<Connection>) => setDraft((current) => ({ ...current, ...next }));
  const [testing, whileTesting] = usePending();
  const [testResult, setTestResult] = useState<WriteResult | null>(null);
  const [saving, whileSaving] = usePending();

  const needsEndpoint = aiProviderNeedsEndpoint(provider);
  // Azure takes an optional endpoint for a custom resource URL.
  const supportsOptionalEndpoint = provider === "azure";
  // A generic endpoint may take a key, though it needs none.
  const takesApiKey = !needsEndpoint || provider === "generic-openai";
  // A stored key counts only for the provider it was saved with.
  const isApiKeyConfigured = !!aiConfig?.apiKey && aiConfig?.provider === provider;
  const canFetchModels = enabled && (needsEndpoint ? endpoint : apiKey || isApiKeyConfigured);

  const {
    models: availableModels,
    refusal: modelRefusal,
    isLoading: isLoadingModels,
  } = useAvailableModelsQuery(
    canFetchModels
      ? { provider, endpoint: endpoint || undefined, apiKey: apiKey || undefined }
      : null
  );

  const modelOptions: ModelOption[] = availableModels.map((m) => ({
    id: m.id,
    label: m.id,
    tag: m.supportsVision ? t("vision") : undefined,
  }));
  const hasValidConfig =
    missingAISetting({
      provider,
      endpoint,
      model,
      apiKey: apiKey.trim() || (isApiKeyConfigured ? aiConfig?.apiKey : undefined),
    }) === null;
  const canEnable = !enabled || hasValidConfig;
  const showValidationWarning = enabled && !hasValidConfig;
  const hasChanges =
    !!aiConfig &&
    (apiKey.trim() !== "" ||
      Object.entries(draft).some(([field, value]) => value !== stored[field as keyof Connection]));

  useReportDirty(hasChanges, onDirtyChange);
  const handleRevealApiKey = () => fetchConfigSecret(ServerConfigKeys.AI_CONFIG, "apiKey");

  const handleProviderChange = (newProvider: AIConfig["provider"]) => {
    if (newProvider !== provider) {
      // A key and models belong to one provider.
      setApiKey("");
      // A cloud API takes no endpoint; Azure keeps its optional one.
      const dropsEndpoint = !aiProviderNeedsEndpoint(newProvider) && newProvider !== "azure";

      change({
        provider: newProvider,
        model: "",
        visionModel: "",
        ...(dropsEndpoint && { endpoint: "" }),
      });
    }
  };
  const handleTest = async () => {
    setTestResult(null);
    await whileTesting(() =>
      testAIEndpoint({
        provider,
        endpoint: endpoint || undefined,
        apiKey: apiKey || undefined,
      }).then(setTestResult)
    );
  };
  const handleSave = async () => {
    if (!aiConfig || (enabled && !hasValidConfig)) return;
    await whileSaving(() =>
      updateAIConfig({
        // The rest of the block belongs to the sections under "What AI does".
        ...aiConfig,
        ...draft,
        endpoint: endpoint || undefined,
        visionModel: visionModel || undefined,
        apiKey: apiKey || undefined,
      })
        // A saved key lives on the server; left in state it reads as unsaved.
        .then((answer) => {
          if (answer) setApiKey("");
        })
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <SwitchRow description={t("enableAIDescription")} title={t("enableAI")}>
        <SettingsSwitch isSelected={enabled} onValueChange={(on) => change({ enabled: on })} />
      </SwitchRow>

      {showValidationWarning && <Note status="warning">{t("configureWarning")}</Note>}

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <ProviderSelect
          isDisabled={!enabled}
          label={t("provider")}
          messages="settings.admin.aiConfig.providers"
          options={PROVIDER_OPTIONS}
          value={provider}
          onChange={handleProviderChange}
        />

        {needsEndpoint && (
          <TextField
            isDisabled={!enabled}
            value={endpoint}
            onChange={(value) => change({ endpoint: value })}
          >
            <Label>{t("endpointUrl")}</Label>
            <Input
              variant="secondary"
              placeholder={
                provider === "ollama" ? "http://localhost:11434" : "http://localhost:1234"
              }
            />
          </TextField>
        )}

        {supportsOptionalEndpoint && (
          <TextField
            isDisabled={!enabled}
            value={endpoint}
            onChange={(value) => change({ endpoint: value })}
          >
            <Label>{t("azureEndpoint")}</Label>
            <Input variant="secondary" placeholder="https://your-resource.openai.azure.com" />
            <Description>{t("azureEndpointDescription")}</Description>
          </TextField>
        )}

        {takesApiKey && (
          <SecretInput
            isConfigured={isApiKeyConfigured}
            isDisabled={!enabled}
            label={t("apiKey")}
            placeholder={t("apiKeyPlaceholder")}
            value={apiKey}
            onReveal={handleRevealApiKey}
            onValueChange={setApiKey}
          />
        )}

        <ModelPicker
          isDisabled={!enabled || !canFetchModels}
          isLoading={isLoadingModels}
          label={t("model")}
          options={modelOptions}
          placeholder={t("model")}
          refusal={modelRefusal}
          value={model}
          onChange={(value) => change({ model: value })}
        />

        <ModelPicker
          description={t("visionModelDescription")}
          isDisabled={!enabled || !canFetchModels}
          isLoading={isLoadingModels}
          label={t("visionModel")}
          options={modelOptions}
          placeholder={t("visionModel")}
          refusal={modelRefusal}
          value={visionModel}
          onChange={(value) => change({ visionModel: value })}
        />
      </div>

      <AdvancedDisclosure label={t("advanced")}>
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium">
            {t("temperature", {
              value: temperature,
            })}
          </label>
          <Slider
            aria-label={t("temperatureLabel")}
            className="max-w-md"
            isDisabled={!enabled}
            maxValue={2}
            minValue={0}
            step={0.1}
            value={temperature}
            onChange={(v) => change({ temperature: v as number })}
          >
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
          <span className="text-muted text-xs">{t("temperatureHint")}</span>
        </div>

        <TextField
          isDisabled={!enabled}
          type="number"
          value={maxTokens.toString()}
          onChange={(value) => change({ maxTokens: parseInt(value) || 10000 })}
        >
          <Label>{t("maxTokens")}</Label>
          <Input variant="secondary" />
        </TextField>

        <TextField
          isDisabled={!enabled}
          type="number"
          value={timeoutMs.toString()}
          onChange={(value) => change({ timeoutMs: parseInt(value) || DEFAULT_AI_TIMEOUT_MS })}
        >
          <Label>{t("requestTimeout")}</Label>
          <Input variant="secondary" />
        </TextField>
      </AdvancedDisclosure>

      <ConnectionTestResult result={testResult} successLabel={t("connectionSuccess")} />

      <ActionButtonGroup className="pt-2">
        <ActionButton action="test" isDisabled={!enabled} isPending={testing} onPress={handleTest}>
          {tActions("test")}
        </ActionButton>
        <ActionButton
          action="save"
          isDisabled={!canEnable || !hasChanges}
          isPending={saving}
          onPress={handleSave}
        >
          {tActions("save")}
        </ActionButton>
      </ActionButtonGroup>
    </div>
  );
}
