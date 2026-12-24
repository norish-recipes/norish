"use client";

import { useFormatter, useTranslations } from "next-intl";

import { useAIKeyRejectionsQuery } from "@norish/shared-react/admin";

/** Each settings block's heading under AI processing, by the config key a rejection names. */
const BLOCK_TITLES = {
  ai_config: "aiConfig.title",
  transcription_config: "transcription.title",
  image_generation_config: "imageGeneration.title",
  decision_config: "decisionModel.title",
} as const;

/** The AI keys refused or missing, in the admin's words; null while every key answers. Mount it for an admin only. */
export function useAIKeyRejections() {
  const t = useTranslations("common.aiKeyRejected");
  const tBlocks = useTranslations("settings.admin.aiProcessing");
  const format = useFormatter();
  const data = useAIKeyRejectionsQuery();

  if (data.length === 0) return null;

  const titles = (rejections: typeof data) =>
    format.list(rejections.map((rejection) => tBlocks(BLOCK_TITLES[rejection.block])));
  const missing = data.filter((rejection) => rejection.reason === "missing");
  const refused = data.filter((rejection) => rejection.reason === "refused");
  const [since] = refused.map((rejection) => rejection.since).sort((a, b) => (a < b ? -1 : 1));

  return {
    /** Changes when another block is refused, or a block is refused anew after it answered. */
    id: data.map((r) => `${r.block}@${r.reason === "refused" ? r.since : r.reason}`).join(","),
    title: t(since ? "title" : "missingTitle"),
    description: [
      since &&
        t("description", {
          blocks: titles(refused),
          since: format.dateTime(new Date(since), { dateStyle: "medium", timeStyle: "short" }),
        }),
      missing.length > 0 && t("missing", { blocks: titles(missing) }),
    ]
      .filter(Boolean)
      .join(" "),
  };
}
