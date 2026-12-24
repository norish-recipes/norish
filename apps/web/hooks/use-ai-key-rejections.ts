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

/**
 * The AI keys the provider is refusing, in the admin's words: which blocks, and since when; and
 * the blocks that have no key they can use. Null while every key answers. An admin-only read:
 * only an admin's components mount it.
 */
export function useAIKeyRejections() {
  const t = useTranslations("common.aiKeyRejected");
  const tBlocks = useTranslations("settings.admin.aiProcessing");
  const format = useFormatter();
  const data = useAIKeyRejectionsQuery();

  if (data.length === 0) return null;

  const titles = (rejections: typeof data) =>
    format.list(rejections.map((rejection) => tBlocks(BLOCK_TITLES[rejection.block])));
  const missing = data.filter((rejection) => rejection.since === null);
  const refused = data.filter((rejection) => rejection.since !== null);
  const [since] = refused
    .flatMap((rejection) => rejection.since ?? [])
    .sort((a, b) => (a < b ? -1 : 1));

  return {
    /** Changes when another block is refused, or a block is refused anew after it answered. */
    id: data.map((rejection) => `${rejection.block}@${rejection.since ?? "missing"}`).join(","),
    title: t("title"),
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
