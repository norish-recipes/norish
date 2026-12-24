"use client";

import { useState } from "react";
import { SwitchRow } from "@/components/settings/setting-row";
import SettingsSwitch from "@/components/settings/settings-switch";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { Note } from "@/components/shared/note";
import { usePending } from "@/hooks/use-pending";
import { Description, Input, InputGroup, Label, Separator, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { ServerConfigKeys } from "@norish/config/zod/server-config";
import {
  useAdminConfig,
  useAIConfigMutations,
  useVideoConfigMutation,
  useYtDlpVersionQuery,
} from "@norish/shared-react/admin";

import { transcriptionState } from "../../hooks/use-ai-sections";
import { useReportDirty } from "../../hooks/use-report-dirty";
import { AdvancedDisclosure } from "./advanced-disclosure";

export default function RecipeImportsForm({
  onDirtyChange,
}: {
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const t = useTranslations("settings.admin.videoConfig");
  const tAI = useTranslations("settings.admin.aiConfig");
  const tActions = useTranslations("common.actions");
  const videoConfig = useAdminConfig(ServerConfigKeys.VIDEO_CONFIG);
  const aiConfig = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const transcriptionConfig = useAdminConfig(ServerConfigKeys.TRANSCRIPTION_CONFIG);
  const updateVideoConfig = useVideoConfigMutation();
  const { save: updateAIConfig } = useAIConfigMutations();

  const [enabled, setEnabled] = useState(videoConfig?.enabled ?? false);
  const [maxLengthSeconds, setMaxLengthSeconds] = useState(videoConfig?.maxLengthSeconds ?? 120);
  const [maxVideoFileSizeMB, setMaxVideoFileSizeMB] = useState(
    videoConfig ? Math.round(videoConfig.maxVideoFileSize / (1024 * 1024)) : 100
  );
  const [selectThumbnail, setSelectThumbnail] = useState(videoConfig?.selectThumbnail ?? true);
  const [ytDlpProxy, setYtDlpProxy] = useState(videoConfig?.ytDlpProxy ?? "");
  const storedAlwaysUseAI = aiConfig?.alwaysUseAI ?? false;
  const [alwaysUseAI, setAlwaysUseAI] = useState(storedAlwaysUseAI);
  const [prevAlwaysUseAI, setPrevAlwaysUseAI] = useState(storedAlwaysUseAI);
  const [saving, whileSaving] = usePending();
  const [prevVideoConfig, setPrevVideoConfig] = useState(videoConfig);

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
  if (storedAlwaysUseAI !== prevAlwaysUseAI) {
    setPrevAlwaysUseAI(storedAlwaysUseAI);
    setAlwaysUseAI(storedAlwaysUseAI);
  }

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
  const isAIEnabled = aiConfig?.enabled ?? false;
  const hasValidTranscription = transcriptionState(transcriptionConfig, aiConfig) === "ready";
  const showValidationWarning = isAIEnabled && enabled && !hasValidTranscription;
  const isVideoUiDisabled = !enabled || !isAIEnabled;
  const hasVideoChanges =
    !!videoConfig &&
    (enabled !== videoConfig.enabled ||
      maxLengthSeconds !== videoConfig.maxLengthSeconds ||
      maxVideoFileSizeMB !== Math.round(videoConfig.maxVideoFileSize / (1024 * 1024)) ||
      selectThumbnail !== videoConfig.selectThumbnail ||
      ytDlpProxy !== (videoConfig.ytDlpProxy ?? ""));
  const hasAIChanges = !!aiConfig && alwaysUseAI !== storedAlwaysUseAI;
  const hasChanges = hasVideoChanges || hasAIChanges;
  // Video imports are not saved as on without the transcription they need.
  const canSave = hasChanges && !(hasVideoChanges && enabled && !hasValidTranscription);

  useReportDirty(hasChanges, onDirtyChange);
  const handleSave = async () => {
    await whileSaving(async () => {
      if (hasAIChanges) await updateAIConfig({ ...aiConfig, alwaysUseAI });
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
      <SwitchRow description={tAI("alwaysUseAIDescription")} title={tAI("alwaysUseAI")}>
        <SettingsSwitch
          aria-label={tAI("alwaysUseAI")}
          isDisabled={!isAIEnabled}
          isSelected={alwaysUseAI}
          onValueChange={setAlwaysUseAI}
        />
      </SwitchRow>

      <Separator />

      <SwitchRow description={t("enableVideoDescription")} title={t("enableVideo")}>
        <SettingsSwitch
          aria-label={t("enableVideo")}
          isDisabled={!isAIEnabled}
          isSelected={enabled}
          onValueChange={setEnabled}
        />
      </SwitchRow>

      {showValidationWarning && <Note status="warning">{t("configureWarning")}</Note>}

      <div className="grid gap-4 sm:grid-cols-2">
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
      </div>

      <SwitchRow description={t("selectThumbnailDescription")} title={t("selectThumbnail")}>
        <SettingsSwitch
          isDisabled={isVideoUiDisabled}
          isSelected={selectThumbnail}
          onValueChange={setSelectThumbnail}
        />
      </SwitchRow>

      <AdvancedDisclosure label={t("ytDlpAdvanced")}>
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
      </AdvancedDisclosure>

      <ActionButtonGroup className="pt-2">
        <ActionButton action="save" isDisabled={!canSave} isPending={saving} onPress={handleSave}>
          {tActions("save")}
        </ActionButton>
      </ActionButtonGroup>
    </div>
  );
}
