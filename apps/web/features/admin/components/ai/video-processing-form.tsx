"use client";

import { useState } from "react";
import { SwitchRow } from "@/components/settings/setting-row";
import SettingsSwitch from "@/components/settings/settings-switch";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { Note } from "@/components/shared/note";
import SecretInput from "@/components/shared/secret-input";
import { usePending } from "@/hooks/use-pending";
import { Description, Input, InputGroup, Label, Separator, TextField } from "@heroui/react";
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
  useVideoConfigMutation,
  useYtDlpVersionQuery,
} from "@norish/shared-react/admin";

import { useReportDirty } from "../../hooks/use-report-dirty";
import { ModelPicker } from "./model-picker";
import { ProviderSelect } from "./provider-select";

interface VideoProcessingFormProps {
  onDirtyChange?: (isDirty: boolean) => void;
}
const TRANSCRIPTION_PROVIDER_OPTIONS: TranscriptionProvider[] = [
  "disabled",
  "openai",
  "groq",
  "mistral",
  "azure",
  "ollama",
  "generic-openai",
];
export default function VideoProcessingForm({ onDirtyChange }: VideoProcessingFormProps) {
  const t = useTranslations("settings.admin.videoConfig");
  const tActions = useTranslations("common.actions");
  const videoConfig = useAdminConfig(ServerConfigKeys.VIDEO_CONFIG);
  const transcriptionConfig = useAdminConfig(ServerConfigKeys.TRANSCRIPTION_CONFIG);
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG, (ai) => ({
    enabled: ai?.enabled ?? false,
    provider: ai?.provider,
    hasApiKey: !!ai?.apiKey,
  }));
  const updateVideoConfig = useVideoConfigMutation();
  const updateTranscriptionConfig = useTranscriptionConfigMutation();
  const fetchConfigSecret = useConfigSecret();

  // Combined video + transcription config state
  const [enabled, setEnabled] = useState(videoConfig?.enabled ?? false);
  const [maxLengthSeconds, setMaxLengthSeconds] = useState(videoConfig?.maxLengthSeconds ?? 120);
  const [maxVideoFileSizeMB, setMaxVideoFileSizeMB] = useState(
    videoConfig ? Math.round(videoConfig.maxVideoFileSize / (1024 * 1024)) : 100
  );
  const [selectThumbnail, setSelectThumbnail] = useState(videoConfig?.selectThumbnail ?? true);
  const [ytDlpProxy, setYtDlpProxy] = useState(videoConfig?.ytDlpProxy ?? "");
  const [transcriptionProvider, setTranscriptionProvider] = useState<TranscriptionProvider>(
    transcriptionConfig?.provider ?? "disabled"
  );
  const [transcriptionEndpoint, setTranscriptionEndpoint] = useState(
    transcriptionConfig?.endpoint ?? ""
  );
  const [transcriptionApiKey, setTranscriptionApiKey] = useState("");
  const [isTranscriptionKeyCleared, setIsTranscriptionKeyCleared] = useState(false);
  const [transcriptionModel, setTranscriptionModel] = useState(transcriptionConfig?.model ?? "");
  const [saving, whileSaving] = usePending();
  const [prevVideoConfig, setPrevVideoConfig] = useState(videoConfig);
  const [prevTranscriptionConfig, setPrevTranscriptionConfig] = useState(transcriptionConfig);

  if (videoConfig !== prevVideoConfig) {
    setPrevVideoConfig(videoConfig);
    if (videoConfig) {
      setEnabled(videoConfig.enabled);
      setMaxLengthSeconds(videoConfig.maxLengthSeconds);
      setMaxVideoFileSizeMB(Math.round(videoConfig.maxVideoFileSize / (1024 * 1024)));
      setSelectThumbnail(videoConfig.selectThumbnail);
      setYtDlpProxy(videoConfig.ytDlpProxy ?? "");
    }
  }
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
  const isAIEnabled = aiConfig?.enabled ?? false;

  // The fetch and the picker share this: cloud providers may reuse the same provider's
  // AI key, local ones answer to an endpoint alone.
  const hasTranscriptionCredentials = needsTranscriptionApiKey
    ? !!transcriptionApiKey || isTranscriptionApiKeyConfigured || isAIApiKeyConfigured
    : !needsTranscriptionEndpoint || !!transcriptionEndpoint;
  const canFetchTranscriptionModels =
    transcriptionEnabled && supportsModelListing && hasTranscriptionCredentials;
  // The server's yt-dlp binary, read even with video off: that is when imports broke.
  const {
    version: ytDlpVersion,
    error: ytDlpVersionError,
    isLoading: isLoadingYtDlpVersion,
  } = useYtDlpVersionQuery();
  // A failed read says "unknown", never "no binary".
  const ytDlpVersionLabel = isLoadingYtDlpVersion
    ? t("ytDlpVersionLoading")
    : ytDlpVersionError
      ? t("ytDlpVersionUnknown")
      : (ytDlpVersion ?? t("ytDlpVersionMissing"));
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
    setTranscriptionModel("");
    // Clear endpoint when switching to cloud providers (they don't need one)
    if (!transcriptionProviderNeedsEndpoint(newProvider)) {
      setTranscriptionEndpoint("");
    }
  };

  // Validation: Can't enable video processing without valid transcription config
  // API key can fall back to the AI config's, for the same provider
  const hasValidTranscription =
    transcriptionEnabled &&
    (!needsTranscriptionModel || (transcriptionModel ?? "").trim() !== "") &&
    (!needsTranscriptionEndpoint || (transcriptionEndpoint ?? "").trim() !== "") &&
    (!needsTranscriptionApiKey ||
      (transcriptionApiKey ?? "").trim() !== "" ||
      isTranscriptionApiKeyConfigured ||
      isAIApiKeyConfigured);
  const canEnable = !enabled || hasValidTranscription;
  const showValidationWarning = enabled && !hasValidTranscription;
  const isVideoUiDisabled = !enabled || !isAIEnabled;
  const showAiDisabledWarning = !isAIEnabled;
  const hasVideoChanges =
    !!videoConfig &&
    (enabled !== videoConfig.enabled ||
      maxLengthSeconds !== videoConfig.maxLengthSeconds ||
      maxVideoFileSizeMB !== Math.round(videoConfig.maxVideoFileSize / (1024 * 1024)) ||
      selectThumbnail !== videoConfig.selectThumbnail ||
      ytDlpProxy !== (videoConfig.ytDlpProxy ?? ""));
  const hasTranscriptionChanges =
    !!transcriptionConfig &&
    (transcriptionProvider !== transcriptionConfig.provider ||
      transcriptionEndpoint !== (transcriptionConfig.endpoint ?? "") ||
      transcriptionModel !== (transcriptionConfig.model ?? "") ||
      transcriptionApiKey.trim() !== "" ||
      isTranscriptionKeyCleared);
  const hasChanges = hasVideoChanges || hasTranscriptionChanges;
  useReportDirty(hasChanges, onDirtyChange);
  const handleRevealTranscriptionApiKey = () =>
    fetchConfigSecret(ServerConfigKeys.TRANSCRIPTION_CONFIG, "apiKey");
  const handleSave = async () => {
    if (enabled && !hasValidTranscription) return;
    await whileSaving(async () => {
      if (hasTranscriptionChanges) {
        const answer = await updateTranscriptionConfig({
          provider: transcriptionProvider,
          endpoint: transcriptionEndpoint || undefined,
          // Empty removes the stored key, so transcription may use the AI key; omitted keeps it.
          apiKey: transcriptionApiKey || (isTranscriptionKeyCleared ? "" : undefined),
          model: transcriptionModel || undefined,
        });

        // Video imports are not switched on without the transcription they need.
        if (!answer) return;
        // A saved key lives on the server; left in state it reads as unsaved.
        setTranscriptionApiKey("");
        setIsTranscriptionKeyCleared(false);
      }
      if (hasVideoChanges) {
        await updateVideoConfig({
          enabled,
          maxLengthSeconds,
          maxVideoFileSize: maxVideoFileSizeMB * 1024 * 1024,
          selectThumbnail,
          ytDlpProxy: ytDlpProxy || undefined,
        });
      }
    });
  };
  return (
    <div className="flex flex-col gap-4">
      {/* Video Processing Section */}
      <SwitchRow description={t("enableVideoDescription")} title={t("enableVideo")}>
        <SettingsSwitch isDisabled={!isAIEnabled} isSelected={enabled} onValueChange={setEnabled} />
      </SwitchRow>

      {showAiDisabledWarning && <Note status="warning">{t("aiDisabledWarning")}</Note>}

      {showValidationWarning && <Note status="warning">{t("configureWarning")}</Note>}

      <TextField
        isDisabled={isVideoUiDisabled}
        type="number"
        value={maxLengthSeconds.toString()}
        onChange={(value) => setMaxLengthSeconds(parseInt(value) || 120)}
      >
        <Label>{t("maxLength")}</Label>
        <Input variant="secondary" />
        <Description>{t("maxLengthDescription")}</Description>
      </TextField>

      <TextField
        isDisabled={isVideoUiDisabled}
        type="number"
        value={maxVideoFileSizeMB.toString()}
        onChange={(value) => setMaxVideoFileSizeMB(parseInt(value) || 100)}
      >
        <Label>{t("maxFileSize")}</Label>
        <InputGroup variant="secondary">
          <InputGroup.Input min={1} />
          <InputGroup.Suffix>
            <span className="text-muted text-sm">{t("maxFileSizeUnit")}</span>
          </InputGroup.Suffix>
        </InputGroup>
        <Description>{t("maxFileSizeDescription")}</Description>
      </TextField>

      <SwitchRow description={t("selectThumbnailDescription")} title={t("selectThumbnail")}>
        <SettingsSwitch
          isDisabled={isVideoUiDisabled}
          isSelected={selectThumbnail}
          onValueChange={setSelectThumbnail}
        />
      </SwitchRow>

      <TextField isReadOnly value={ytDlpVersionLabel}>
        <Label>{t("ytDlpVersion")}</Label>
        <Input variant="secondary" />
        <Description>{t("ytDlpVersionDescription")}</Description>
      </TextField>

      <TextField isDisabled={isVideoUiDisabled} value={ytDlpProxy} onChange={setYtDlpProxy}>
        <Label>{t("ytDlpProxy")}</Label>
        <Input variant="secondary" placeholder="socks5://127.0.0.1:1080" />
        <Description>{t("ytDlpProxyDescription")}</Description>
      </TextField>

      <Separator className="my-2" />

      {/* Transcription Section */}
      <div className="flex flex-col gap-1">
        <span className="font-medium">{t("transcription")}</span>
        <span className="text-muted text-base">{t("transcriptionDescription")}</span>
      </div>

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

          {needsTranscriptionApiKey && (
            <SecretInput
              description={usesAIProvider ? t("transcriptionApiKeyDescription") : undefined}
              isConfigured={isTranscriptionApiKeyConfigured}
              label={t("transcriptionApiKey")}
              placeholder={usesAIProvider ? t("transcriptionApiKeyPlaceholder") : ""}
              value={transcriptionApiKey}
              onClear={() => setIsTranscriptionKeyCleared(true)}
              onReveal={handleRevealTranscriptionApiKey}
              onValueChange={setTranscriptionApiKey}
            />
          )}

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
        </>
      )}

      <ActionButtonGroup className="pt-2">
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
