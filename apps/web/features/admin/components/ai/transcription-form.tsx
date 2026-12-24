"use client";

import { useState } from "react";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import SecretInput from "@/components/shared/secret-input";
import { usePending } from "@/hooks/use-pending";
import { Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { TranscriptionProvider } from "@norish/config/zod/server-config";
import {
  isCloudTranscriptionProvider,
  ServerConfigKeys,
  transcriptionProviderNeedsEndpoint,
  transcriptionProviderSupportsModelListing,
} from "@norish/config/zod/server-config";
import {
  useAdminConfig,
  useAvailableTranscriptionModelsQuery,
  useConfigSecret,
  useTranscriptionConfigMutation,
} from "@norish/shared-react/admin";

import { useReportDirty } from "../../hooks/use-report-dirty";
import { ModelPicker } from "./model-picker";
import { providerMessageKey, ProviderSelect } from "./provider-select";
import { SharedKeyLine } from "./shared-key-line";

const TRANSCRIPTION_PROVIDER_OPTIONS: TranscriptionProvider[] = [
  "disabled",
  "openai",
  "groq",
  "mistral",
  "azure",
  "ollama",
  "generic-openai",
];

export default function TranscriptionForm({
  onDirtyChange,
}: {
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const t = useTranslations("settings.admin.videoConfig");
  const tAI = useTranslations("settings.admin.aiConfig");
  const tShared = useTranslations("settings.admin.aiProcessing");
  const tActions = useTranslations("common.actions");
  const transcriptionConfig = useAdminConfig(ServerConfigKeys.TRANSCRIPTION_CONFIG);
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG, (ai) => ({
    provider: ai?.provider,
    hasApiKey: !!ai?.apiKey,
  }));
  const updateTranscriptionConfig = useTranscriptionConfigMutation();
  const fetchConfigSecret = useConfigSecret();

  const [transcriptionProvider, setTranscriptionProvider] = useState<TranscriptionProvider>(
    transcriptionConfig?.provider ?? "disabled"
  );
  const [transcriptionEndpoint, setTranscriptionEndpoint] = useState(
    transcriptionConfig?.endpoint ?? ""
  );
  const [transcriptionApiKey, setTranscriptionApiKey] = useState("");
  const [isTranscriptionKeyCleared, setIsTranscriptionKeyCleared] = useState(false);
  const [transcriptionModel, setTranscriptionModel] = useState(transcriptionConfig?.model ?? "");
  const [wantsOwnKey, setWantsOwnKey] = useState(false);
  const [saving, whileSaving] = usePending();
  const [prevTranscriptionConfig, setPrevTranscriptionConfig] = useState(transcriptionConfig);

  if (transcriptionConfig !== prevTranscriptionConfig) {
    setPrevTranscriptionConfig(transcriptionConfig);
    if (transcriptionConfig) {
      setTranscriptionProvider(transcriptionConfig.provider);
      setTranscriptionEndpoint(transcriptionConfig.endpoint ?? "");
      setTranscriptionModel(transcriptionConfig.model ?? "");
    }
  }
  const transcriptionEnabled = transcriptionProvider !== "disabled";
  const needsTranscriptionEndpoint = transcriptionProviderNeedsEndpoint(transcriptionProvider);
  const needsTranscriptionApiKey = isCloudTranscriptionProvider(transcriptionProvider);
  const supportsOptionalApiKey = transcriptionProvider === "generic-openai";
  const needsTranscriptionModel = transcriptionEnabled;
  const supportsModelListing = transcriptionProviderSupportsModelListing(transcriptionProvider);
  // A stored (masked) key counts only for the provider it was saved with.
  const providerMatchesSaved = transcriptionProvider === transcriptionConfig?.provider;
  const isTranscriptionApiKeyConfigured =
    !isTranscriptionKeyCleared && providerMatchesSaved && !!transcriptionConfig?.apiKey;
  const usesAIProvider = transcriptionProvider === aiConfig?.provider;
  const isAIApiKeyConfigured = usesAIProvider && (aiConfig?.hasApiKey ?? false);

  // The fetch and the picker share this: cloud providers may reuse the same provider's
  // AI key, local ones answer to an endpoint alone.
  const hasTranscriptionCredentials = needsTranscriptionApiKey
    ? !!transcriptionApiKey || isTranscriptionApiKeyConfigured || isAIApiKeyConfigured
    : !needsTranscriptionEndpoint || !!transcriptionEndpoint;
  const canFetchTranscriptionModels =
    transcriptionEnabled && supportsModelListing && hasTranscriptionCredentials;
  const sharesAIKey =
    isAIApiKeyConfigured &&
    !isTranscriptionApiKeyConfigured &&
    !wantsOwnKey &&
    !transcriptionApiKey;
  const {
    models: availableTranscriptionModels,
    refusal: transcriptionRefusal,
    isLoading: isLoadingTranscriptionModels,
  } = useAvailableTranscriptionModelsQuery(
    canFetchTranscriptionModels
      ? {
          provider: transcriptionProvider,
          endpoint: transcriptionEndpoint || undefined,
          apiKey: transcriptionApiKey || undefined,
        }
      : null
  );

  // Auto-select first available model if none selected
  if (
    !transcriptionModel &&
    availableTranscriptionModels.length > 0 &&
    !isLoadingTranscriptionModels
  ) {
    const firstModel = availableTranscriptionModels[0];

    if (firstModel) {
      setTranscriptionModel(firstModel.id);
    }
  }

  // Clear transcription config when provider changes - will auto-select first available model
  const handleTranscriptionProviderChange = (newProvider: TranscriptionProvider) => {
    if (newProvider === transcriptionProvider) return;
    setTranscriptionProvider(newProvider);
    // Clear API key and model when switching providers
    setTranscriptionApiKey("");
    setWantsOwnKey(false);
    setTranscriptionModel("");
    // Clear endpoint when switching to cloud providers (they don't need one)
    if (!transcriptionProviderNeedsEndpoint(newProvider)) {
      setTranscriptionEndpoint("");
    }
  };

  const hasChanges =
    !!transcriptionConfig &&
    (transcriptionProvider !== transcriptionConfig.provider ||
      transcriptionEndpoint !== (transcriptionConfig.endpoint ?? "") ||
      transcriptionModel !== (transcriptionConfig.model ?? "") ||
      transcriptionApiKey.trim() !== "" ||
      isTranscriptionKeyCleared);

  useReportDirty(hasChanges, onDirtyChange);
  const handleRevealTranscriptionApiKey = () =>
    fetchConfigSecret(ServerConfigKeys.TRANSCRIPTION_CONFIG, "apiKey");
  const handleSave = async () => {
    await whileSaving(async () => {
      const answer = await updateTranscriptionConfig({
        provider: transcriptionProvider,
        endpoint: transcriptionEndpoint || undefined,
        // Empty removes the stored key, so transcription may use the AI key; omitted keeps it.
        apiKey: transcriptionApiKey || (isTranscriptionKeyCleared ? "" : undefined),
        model: transcriptionModel || undefined,
      });

      if (!answer) return;
      // A saved key lives on the server; left in state it reads as unsaved.
      setTranscriptionApiKey("");
      setIsTranscriptionKeyCleared(false);
      setWantsOwnKey(false);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <ProviderSelect
        label={t("transcriptionProvider")}
        messages="settings.admin.videoConfig.transcriptionProviders"
        options={TRANSCRIPTION_PROVIDER_OPTIONS}
        value={transcriptionProvider}
        onChange={handleTranscriptionProviderChange}
      />

      {transcriptionEnabled && (
        <>
          {needsTranscriptionEndpoint && (
            <TextField value={transcriptionEndpoint} onChange={setTranscriptionEndpoint}>
              <Label>{t("transcriptionEndpoint")}</Label>
              <Input
                variant="secondary"
                placeholder={
                  transcriptionProvider === "ollama"
                    ? "http://localhost:11434"
                    : transcriptionProvider === "generic-openai"
                      ? t("transcriptionEndpointPlaceholderGeneric")
                      : "https://api.example.com/v1"
                }
              />
              <Description>{t("transcriptionEndpointDescription")}</Description>
            </TextField>
          )}

          {needsTranscriptionModel && supportsModelListing && (
            <ModelPicker
              description={t("transcriptionModelDescription")}
              isDisabled={!hasTranscriptionCredentials}
              isLoading={isLoadingTranscriptionModels}
              label={t("transcriptionModel")}
              options={availableTranscriptionModels.map((m) => ({ id: m.id, label: m.name }))}
              placeholder={t("transcriptionModelPlaceholder")}
              refusal={transcriptionRefusal}
              value={transcriptionModel}
              onChange={setTranscriptionModel}
            />
          )}

          {needsTranscriptionModel && !supportsModelListing && (
            <TextField value={transcriptionModel} onChange={setTranscriptionModel}>
              <Label>{t("transcriptionModel")}</Label>
              <Input variant="secondary" placeholder={t("transcriptionModelPlaceholder")} />
              <Description>{t("transcriptionModelDescription")}</Description>
            </TextField>
          )}

          {needsTranscriptionApiKey &&
            (sharesAIKey ? (
              <SharedKeyLine
                label={t("transcriptionApiKey")}
                provider={tAI(`providers.${providerMessageKey(transcriptionProvider)}` as never)}
                onUseAnother={() => setWantsOwnKey(true)}
              />
            ) : (
              <SecretInput
                description={
                  usesAIProvider
                    ? t("transcriptionApiKeyDescription")
                    : tShared("ownKey", {
                        provider: t(
                          `transcriptionProviders.${providerMessageKey(transcriptionProvider)}` as never
                        ),
                      })
                }
                isConfigured={isTranscriptionApiKeyConfigured}
                label={t("transcriptionApiKey")}
                placeholder={usesAIProvider ? t("transcriptionApiKeyPlaceholder") : ""}
                value={transcriptionApiKey}
                onClear={() => setIsTranscriptionKeyCleared(true)}
                onReveal={handleRevealTranscriptionApiKey}
                onValueChange={setTranscriptionApiKey}
              />
            ))}

          {supportsOptionalApiKey && (
            <SecretInput
              description={t("transcriptionApiKeyOptionalDescription")}
              isConfigured={isTranscriptionApiKeyConfigured}
              label={t("transcriptionApiKeyOptional")}
              placeholder={t("transcriptionApiKeyOptionalPlaceholder")}
              value={transcriptionApiKey}
              onClear={() => setIsTranscriptionKeyCleared(true)}
              onReveal={handleRevealTranscriptionApiKey}
              onValueChange={setTranscriptionApiKey}
            />
          )}
        </>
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
