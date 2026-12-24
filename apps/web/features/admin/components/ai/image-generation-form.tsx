"use client";

import { useState } from "react";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import SecretInput from "@/components/shared/secret-input";
import { usePending } from "@/hooks/use-pending";
import { Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { ImageGenerationProvider } from "@norish/config/zod/server-config";
import {
  imageGenerationProviderNeedsEndpoint,
  isCloudImageGenerationProvider,
  resolveProviderSettings,
  ServerConfigKeys,
} from "@norish/config/zod/server-config";
import {
  useAdminConfig,
  useAvailableModelsQuery,
  useConfigSecret,
  useImageGenerationConfigMutation,
} from "@norish/shared-react/admin";

import { useReportDirty } from "../../hooks/use-report-dirty";
import { providerSettingsOf, useProviderNames } from "../../lib/providers";
import { ModelPicker } from "./model-picker";
import { ProviderSelect } from "./provider-select";
import { SharedKeyLine } from "./shared-key-line";

interface ImageGenerationFormProps {
  onDirtyChange?: (isDirty: boolean) => void;
}

/**
 * Only providers whose SDK package exposes an image model are offered
 * (ADR-0024); the rest of the AI provider list cannot be selected here.
 */
const PROVIDER_OPTIONS: ImageGenerationProvider[] = [
  "disabled",
  "openai",
  "google",
  "azure",
  "ollama",
  "lm-studio",
  "generic-openai",
];

export default function ImageGenerationForm({ onDirtyChange }: ImageGenerationFormProps) {
  const t = useTranslations("settings.admin.imageGenerationConfig");
  const tShared = useTranslations("settings.admin.aiProcessing");
  const tActions = useTranslations("common.actions");
  const imageGenerationConfig = useAdminConfig(ServerConfigKeys.IMAGE_GENERATION_CONFIG);
  const names = useProviderNames();
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG, providerSettingsOf);
  const updateImageGenerationConfig = useImageGenerationConfigMutation();
  const fetchConfigSecret = useConfigSecret();
  const [provider, setProvider] = useState<ImageGenerationProvider>(
    imageGenerationConfig?.provider ?? "disabled"
  );
  const [model, setModel] = useState(imageGenerationConfig?.model ?? "");
  const [endpoint, setEndpoint] = useState(imageGenerationConfig?.endpoint ?? "");
  const [apiKey, setApiKey] = useState("");
  const [isApiKeyCleared, setIsApiKeyCleared] = useState(false);
  const [wantsOwnKey, setWantsOwnKey] = useState(false);
  const [saving, whileSaving] = usePending();

  const [prevImageGenerationConfig, setPrevImageGenerationConfig] = useState(imageGenerationConfig);

  if (imageGenerationConfig !== prevImageGenerationConfig) {
    setPrevImageGenerationConfig(imageGenerationConfig);
    if (imageGenerationConfig) {
      setProvider(imageGenerationConfig.provider);
      setModel(imageGenerationConfig.model ?? "");
      setEndpoint(imageGenerationConfig.endpoint ?? "");
    }
  }

  const enabled = provider !== "disabled";
  const needsEndpoint = enabled && imageGenerationProviderNeedsEndpoint(provider);
  const supportsOptionalEndpoint = provider === "azure";
  const isCloud = enabled && isCloudImageGenerationProvider(provider);
  const showApiKey = isCloud || provider === "generic-openai";
  // Endpoint and key fall back to the AI configuration when the provider
  // matches, so a matching setup needs neither typed again.
  const aiProviderMatches = enabled && aiConfig?.provider === provider;
  // Its own key and a borrowed AI key stay apart: only its own can be revealed.
  const hasOwnApiKey =
    !isApiKeyCleared &&
    !!imageGenerationConfig?.apiKey &&
    imageGenerationConfig.provider === provider;
  // What a request would take from the AI block for what this form leaves empty.
  const borrowed = resolveProviderSettings({ provider }, aiConfig);
  const inheritsAiApiKey = !hasOwnApiKey && !!borrowed.apiKey;

  const canFetchModels =
    enabled &&
    (isCloud
      ? !!apiKey || hasOwnApiKey || inheritsAiApiKey
      : (endpoint ?? "").trim() !== "" || aiProviderMatches);

  const {
    models: availableModels,
    refusal: modelRefusal,
    isLoading: isLoadingModels,
  } = useAvailableModelsQuery(
    // Every drawing provider is also an AI provider, so this assignment
    // type-checks without a cast — and fails the build if the enums diverge.
    canFetchModels
      ? {
          provider,
          endpoint: endpoint || borrowed.endpoint,
          apiKey: apiKey || undefined,
          // Only the provider's models that can draw, where their names say so; any name may still be typed.
          purpose: "image",
        }
      : null
  );

  const hasChanges =
    provider !== (imageGenerationConfig?.provider ?? "disabled") ||
    model !== (imageGenerationConfig?.model ?? "") ||
    endpoint !== (imageGenerationConfig?.endpoint ?? "") ||
    apiKey.trim() !== "" ||
    isApiKeyCleared;

  useReportDirty(hasChanges, onDirtyChange);

  const handleRevealApiKey = () =>
    fetchConfigSecret(ServerConfigKeys.IMAGE_GENERATION_CONFIG, "apiKey");

  const sharesAIKey = inheritsAiApiKey && !wantsOwnKey && !apiKey;

  const handleProviderChange = (newProvider: ImageGenerationProvider) => {
    if (newProvider === provider) return;
    setProvider(newProvider);
    // Model names and keys never carry across providers.
    setApiKey("");
    setIsApiKeyCleared(false);
    setWantsOwnKey(false);
    setModel("");
    if (!imageGenerationProviderNeedsEndpoint(newProvider) && newProvider !== "azure") {
      setEndpoint("");
    }
  };

  const handleSave = async () => {
    await whileSaving(() =>
      updateImageGenerationConfig({
        provider,
        model: model || undefined,
        endpoint: endpoint || undefined,
        // Empty removes the stored key, so the AI key is used; omitted keeps it.
        apiKey: apiKey || (isApiKeyCleared ? "" : undefined),
      }).then((answer) => {
        if (!answer) return;
        setApiKey("");
        setIsApiKeyCleared(false);
        setWantsOwnKey(false);
      })
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">{t("description")}</p>

      <ProviderSelect
        label={t("provider")}
        messages="settings.admin.imageGenerationConfig.providers"
        options={PROVIDER_OPTIONS}
        value={provider}
        onChange={handleProviderChange}
      />

      {aiProviderMatches && (needsEndpoint || supportsOptionalEndpoint) && (
        <p className="text-muted text-xs">{t("fallbackHint")}</p>
      )}

      {(needsEndpoint || supportsOptionalEndpoint) && (
        <TextField value={endpoint} onChange={setEndpoint}>
          <Label>{t("endpoint")}</Label>
          <Input
            variant="secondary"
            placeholder={
              provider === "azure"
                ? "https://your-resource.openai.azure.com"
                : provider === "ollama"
                  ? "http://localhost:11434"
                  : "http://localhost:1234"
            }
          />
          {supportsOptionalEndpoint && <Description>{t("endpointOptional")}</Description>}
        </TextField>
      )}

      {sharesAIKey && (
        <SharedKeyLine
          label={t("apiKey")}
          provider={names.image(provider)}
          // A provider without a key field has none to offer.
          onUseAnother={showApiKey ? () => setWantsOwnKey(true) : undefined}
        />
      )}

      {showApiKey && !sharesAIKey && (
        <SecretInput
          description={
            isCloud && !aiProviderMatches
              ? tShared("ownKey", { provider: names.image(provider) })
              : undefined
          }
          isConfigured={hasOwnApiKey}
          label={t("apiKey")}
          placeholder={t("apiKeyPlaceholder")}
          value={apiKey}
          onClear={hasOwnApiKey ? () => setIsApiKeyCleared(true) : undefined}
          onReveal={handleRevealApiKey}
          onValueChange={setApiKey}
        />
      )}

      {enabled && (
        <ModelPicker
          description={t("modelDescription")}
          isDisabled={!canFetchModels}
          isLoading={isLoadingModels}
          label={t("model")}
          options={availableModels.map((available) => ({ id: available.id, label: available.id }))}
          placeholder={t("modelPlaceholder")}
          refusal={modelRefusal}
          value={model}
          onChange={setModel}
        />
      )}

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
    </div>
  );
}
