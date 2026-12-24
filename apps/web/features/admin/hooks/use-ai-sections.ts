"use client";

import { useTranslations } from "next-intl";

import { ServerConfigKeys } from "@norish/config/zod/server-config";
import { useAdminConfig } from "@norish/shared-react/admin";

import type { AISectionId, SectionState } from "../lib/ai-section-state";
import { aiSectionStates } from "../lib/ai-section-state";
import { useProviderNames } from "../lib/providers";

export interface AISection {
  /** The current value, shown on the closed row. */
  value?: string;
  /** Why the row can't work yet. */
  needs?: string;
  /** Said inside the row, each with a button that goes to the section it names. */
  fixes?: { note: string; action: string; target: "ai" | "transcription" }[];
}

/** What each closed row under AI & processing says, from the saved settings. */
export function useAISections(): Record<AISectionId, AISection> {
  const t = useTranslations("settings.admin.aiProcessing");
  const names = useProviderNames();
  const ai = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const video = useAdminConfig(ServerConfigKeys.VIDEO_CONFIG);
  const transcription = useAdminConfig(ServerConfigKeys.TRANSCRIPTION_CONFIG);
  const image = useAdminConfig(ServerConfigKeys.IMAGE_GENERATION_CONFIG);
  const decision = useAdminConfig(ServerConfigKeys.DECISION_CONFIG);
  const prompts = useAdminConfig(ServerConfigKeys.PROMPTS);
  const barcodes = useAdminConfig(ServerConfigKeys.BARCODE_LOOKUP_ENABLED) ?? true;

  const states = aiSectionStates({
    ai,
    video,
    transcription,
    image,
    decision,
    barcodes,
    changedPrompts: prompts?.changedCount,
  });

  // A "provider" value only comes from a row whose block is there and switched on.
  const providerName: Partial<Record<AISectionId, () => string>> = {
    ai: () => names.ai(ai!.provider),
    transcription: () => names.transcription(transcription!.provider),
    imageGeneration: () => names.image(image!.provider),
    decisionModel: () => names.decision(decision!.provider),
  };
  const valueText = (id: AISectionId, value: NonNullable<SectionState["value"]>) => {
    if (value.key === "provider") {
      return [providerName[id]?.(), value.model].filter(Boolean).join(" · ");
    }

    return "count" in value
      ? t(`values.${value.key}`, { count: value.count })
      : t(`values.${value.key}`);
  };
  const toSection = (id: AISectionId): AISection => {
    const { value, needs, fixes } = states[id];

    return {
      value: value && valueText(id, value),
      needs: needs && t(`needs.${needs}`),
      fixes: fixes?.map((fix) => {
        const toAI = fix === "aiOff" || fix === "aiIncomplete";

        return {
          note: t(`notes.${fix}`),
          action: t(toAI ? "notes.setUpAI" : "notes.setUpTranscription"),
          target: toAI ? "ai" : "transcription",
        };
      }),
    };
  };

  return {
    ai: toSection("ai"),
    transcription: toSection("transcription"),
    imageGeneration: toSection("imageGeneration"),
    decisionModel: toSection("decisionModel"),
    recipeImports: toSection("recipeImports"),
    recipeDetails: toSection("recipeDetails"),
    ingredientCatalogue: toSection("ingredientCatalogue"),
    prompts: toSection("prompts"),
  };
}
