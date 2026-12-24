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
import { DEFAULT_AI_TIMEOUT_MS, ServerConfigKeys } from "@norish/config/zod/server-config";
import {
  useAdminConfig,
  useAIConfigMutations,
  useAvailableModelsQuery,
  useConfigSecret,
} from "@norish/shared-react/admin";

import type { ModelOption } from "./model-picker";
import { ENDPOINT_PROVIDERS } from "../../hooks/use-ai-sections";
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
  if (!ai) return undefined;
  const { enabled, provider, endpoint, model, visionModel, temperature, maxTokens, timeoutMs } = ai;

  return { enabled, provider, endpoint, model, visionModel, temperature, maxTokens, timeoutMs };
}
const isCloudProvider = (provider: AIConfig["provider"]) => !ENDPOINT_PROVIDERS.includes(provider);

export default function AIConfigForm({ onDirtyChange }: AIConfigFormProps) {
  const t = useTranslations("settings.admin.aiConfig");
  const tActions = useTranslations("common.actions");
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const { save: updateAIConfig, test: testAIEndpoint } = useAIConfigMutations();
  const fetchConfigSecret = useConfigSecret();
  const [enabled, setEnabled] = useState(aiConfig?.enabled ?? false);
  const [provider, setProvider] = useState(aiConfig?.provider ?? "openai");
  const [endpoint, setEndpoint] = useState(aiConfig?.endpoint ?? "");
  const [model, setModel] = useState(aiConfig?.model ?? "");
  const [visionModel, setVisionModel] = useState(aiConfig?.visionModel ?? "");
  const [apiKey, setApiKey] = useState("");
  const [temperature, setTemperature] = useState(aiConfig?.temperature ?? 0);
  const [maxTokens, setMaxTokens] = useState(aiConfig?.maxTokens ?? 10000);
  const [timeoutMs, setTimeoutMs] = useState(aiConfig?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS);
  const [testing, whileTesting] = usePending();
  const [testResult, setTestResult] = useState<WriteResult | null>(null);
  const [saving, whileSaving] = usePending();

  const needsEndpoint = !isCloudProvider(provider);
  // Azure takes an optional endpoint for a custom resource URL.
  const supportsOptionalEndpoint = provider === "azure";
  const needsApiKey = isCloudProvider(provider) || provider === "generic-openai";
  // A stored key counts only for the provider it was saved with.
  const isApiKeyConfigured = !!aiConfig?.apiKey && aiConfig?.provider === provider;
  const canFetchModels =
    enabled && (isCloudProvider(provider) ? apiKey || isApiKeyConfigured : endpoint);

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
  const connection = useAdminConfig(ServerConfigKeys.AI_CONFIG, connectionOf);
  const [prevConnection, setPrevConnection] = useState(connection);

  if (connection !== prevConnection) {
    setPrevConnection(connection);
    if (aiConfig) {
      setEnabled(aiConfig.enabled);
      setProvider(aiConfig.provider);
      setEndpoint(aiConfig.endpoint ?? "");
      setModel(aiConfig.model);
      setVisionModel(aiConfig.visionModel ?? "");
      setTemperature(aiConfig.temperature);
      setMaxTokens(aiConfig.maxTokens);
      setTimeoutMs(aiConfig.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS);
    }
  }

  const hasValidConfig =
    (model ?? "").trim() !== "" &&
    (!needsEndpoint || (endpoint ?? "").trim() !== "") &&
    (!needsApiKey || (apiKey ?? "").trim() !== "" || isApiKeyConfigured);
  const canEnable = !enabled || hasValidConfig;
  const showValidationWarning = enabled && !hasValidConfig;
  const hasChanges = (() => {
    if (!aiConfig) return false;

    return (
      enabled !== aiConfig.enabled ||
      provider !== aiConfig.provider ||
      endpoint !== (aiConfig.endpoint ?? "") ||
      model !== aiConfig.model ||
      visionModel !== (aiConfig.visionModel ?? "") ||
      temperature !== aiConfig.temperature ||
      maxTokens !== aiConfig.maxTokens ||
      timeoutMs !== (aiConfig.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS) ||
      apiKey.trim() !== ""
    );
  })();

  useReportDirty(hasChanges, onDirtyChange);
  const handleRevealApiKey = () => fetchConfigSecret(ServerConfigKeys.AI_CONFIG, "apiKey");

  const handleProviderChange = (newProvider: AIConfig["provider"]) => {
    if (newProvider !== provider) {
      setProvider(newProvider);
      // A key and models belong to one provider.
      setApiKey("");
      setModel("");
      setVisionModel("");
      // A cloud API takes no endpoint; Azure keeps its optional one.
      if (isCloudProvider(newProvider) && newProvider !== "azure") setEndpoint("");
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
        enabled,
        provider: provider as AIConfig["provider"],
        endpoint: endpoint || undefined,
        model,
        visionModel: visionModel || undefined,
        apiKey: apiKey || undefined,
        temperature,
        maxTokens,
        timeoutMs,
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
        <SettingsSwitch isSelected={enabled} onValueChange={setEnabled} />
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
          <TextField isDisabled={!enabled} value={endpoint} onChange={setEndpoint}>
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
          <TextField isDisabled={!enabled} value={endpoint} onChange={setEndpoint}>
            <Label>{t("azureEndpoint")}</Label>
            <Input variant="secondary" placeholder="https://your-resource.openai.azure.com" />
            <Description>{t("azureEndpointDescription")}</Description>
          </TextField>
        )}

        {needsApiKey && (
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
          onChange={setModel}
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
          onChange={setVisionModel}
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
            onChange={(v) => setTemperature(v as number)}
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
          onChange={(value) => setMaxTokens(parseInt(value) || 10000)}
        >
          <Label>{t("maxTokens")}</Label>
          <Input variant="secondary" />
        </TextField>

        <TextField
          isDisabled={!enabled}
          type="number"
          value={timeoutMs.toString()}
          onChange={(value) => setTimeoutMs(parseInt(value) || DEFAULT_AI_TIMEOUT_MS)}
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
