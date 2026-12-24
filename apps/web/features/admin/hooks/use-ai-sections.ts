"use client";

import { useTranslations } from "next-intl";

import type { AIConfig, TranscriptionConfig } from "@norish/config/zod/server-config";
import {
  DEFAULT_AUTOMATIC_ENRICHMENT,
  DEFAULT_AUTOMATIC_INGREDIENTS,
  DEFAULT_DECISION_MODEL,
  isCloudImageGenerationProvider,
  isCloudTranscriptionProvider,
  ServerConfigKeys,
  transcriptionProviderNeedsEndpoint,
} from "@norish/config/zod/server-config";
import { useAdminConfig } from "@norish/shared-react/admin";

import { providerMessageKey } from "../components/ai/provider-select";

/** The providers reached by URL; every other one is a cloud API reached by key. */
export const ENDPOINT_PROVIDERS: AIConfig["provider"][] = ["ollama", "lm-studio", "generic-openai"];

/** Whether the saved transcription block can run; a cloud one may borrow its own provider's AI key. */
export function transcriptionState(
  transcription: TranscriptionConfig | undefined,
  ai: Pick<AIConfig, "provider" | "apiKey"> | undefined
): "off" | "needsKey" | "incomplete" | "ready" {
  if (!transcription || transcription.provider === "disabled") return "off";
  const { provider } = transcription;

  if (
    isCloudTranscriptionProvider(provider) &&
    !transcription.apiKey &&
    !(ai?.provider === provider && ai.apiKey)
  )
    return "needsKey";

  if (
    !transcription.model?.trim() ||
    (transcriptionProviderNeedsEndpoint(provider) && !transcription.endpoint?.trim())
  )
    return "incomplete";

  return "ready";
}

export type AISectionId =
  | "ai"
  | "transcription"
  | "imageGeneration"
  | "decisionModel"
  | "recipeImports"
  | "recipeDetails"
  | "ingredientCatalogue"
  | "prompts";

export interface AISection {
  /** The current value, shown on the closed row. */
  value?: string;
  /** Why the row can't work yet. */
  needs?: string;
  /** Said inside the row, with a button that goes to the section it names. */
  fix?: { note: string; action: string; target: "ai" | "transcription" };
}

/** What each closed row under AI & processing says, from the saved settings. */
export function useAISections(): Record<AISectionId, AISection> {
  const t = useTranslations("settings.admin.aiProcessing");
  const tAll = useTranslations("settings.admin");
  const ai = useAdminConfig(ServerConfigKeys.AI_CONFIG);
  const video = useAdminConfig(ServerConfigKeys.VIDEO_CONFIG);
  const transcription = useAdminConfig(ServerConfigKeys.TRANSCRIPTION_CONFIG);
  const image = useAdminConfig(ServerConfigKeys.IMAGE_GENERATION_CONFIG);
  const decision = useAdminConfig(ServerConfigKeys.DECISION_CONFIG);
  const prompts = useAdminConfig(ServerConfigKeys.PROMPTS);
  const barcodes = useAdminConfig(ServerConfigKeys.BARCODE_LOOKUP_ENABLED) ?? true;

  const providerName = (messages: string, provider: string) =>
    tAll(`${messages}.${providerMessageKey(provider)}` as Parameters<typeof tAll>[0]);
  const joined = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");
  const off = { value: t("values.off") };
  const needsKey = { needs: t("needs.apiKey") };
  const aiOn = ai?.enabled ?? false;
  const needsAI: AISection = {
    needs: t("needs.aiProvider"),
    fix: { note: t("notes.aiOff"), action: t("notes.setUpAI"), target: "ai" },
  };

  const aiRow = (): AISection => {
    if (!aiOn) return ai?.apiKey || ai?.endpoint ? off : { value: t("values.notSetUp") };
    if (!ai || (!ENDPOINT_PROVIDERS.includes(ai.provider) && !ai.apiKey)) return needsKey;

    return { value: joined(providerName("aiConfig.providers", ai.provider), ai.model) };
  };

  const transcriptionRow = (): AISection => {
    const state = transcriptionState(transcription, ai);

    if (state === "off" || !transcription) return off;
    if (state === "needsKey") return needsKey;

    return { value: providerName("videoConfig.transcriptionProviders", transcription.provider) };
  };

  const imageRow = (): AISection => {
    if (!aiOn) return needsAI;
    if (!image || image.provider === "disabled") return off;
    const borrows = ai?.provider === image.provider && !!ai.apiKey;

    if (isCloudImageGenerationProvider(image.provider) && !image.apiKey && !borrows)
      return needsKey;

    return {
      value: joined(providerName("imageGenerationConfig.providers", image.provider), image.model),
    };
  };

  const decisionRow = (): AISection => {
    if (!decision || decision.provider === "disabled") return off;
    if (!decision.apiKey) return needsKey;

    return {
      value: joined(
        providerName("decisionConfig.providers", decision.provider),
        decision.model ?? DEFAULT_DECISION_MODEL
      ),
    };
  };

  const importsRow = (): AISection => {
    if (!aiOn) return needsAI;
    const state = transcriptionState(transcription, ai);

    if (state === "ready") {
      return { value: t(video?.enabled ? "values.videosOn" : "values.videosOff") };
    }

    return {
      needs: t("needs.transcription"),
      fix: {
        note: t(state === "off" ? "notes.videosOff" : "notes.videosIncomplete"),
        action: t("notes.setUpTranscription"),
        target: "transcription",
      },
    };
  };

  const detailsRow = (): AISection => {
    if (!aiOn) return needsAI;
    const kinds = ai?.automaticEnrichment ?? DEFAULT_AUTOMATIC_ENRICHMENT;

    return { value: t("values.automatic", { count: Object.values(kinds).filter(Boolean).length }) };
  };

  // Barcodes work without AI, so the row still says whether they are on.
  const catalogueRow = (): AISection => {
    if (!aiOn)
      return { ...needsAI, value: t(barcodes ? "values.barcodesOn" : "values.barcodesOff") };
    const canDrawIcons = !!image && image.provider !== "disabled";
    const kinds = ai?.automaticIngredients ?? DEFAULT_AUTOMATIC_INGREDIENTS;
    const count = Object.entries(kinds).filter(
      ([kind, on]) => on && (kind !== "icon" || canDrawIcons)
    ).length;

    return { value: t("values.automatic", { count }) };
  };

  const changed = prompts?.changedCount ?? 0;

  return {
    ai: aiRow(),
    transcription: transcriptionRow(),
    imageGeneration: imageRow(),
    decisionModel: decisionRow(),
    recipeImports: importsRow(),
    recipeDetails: detailsRow(),
    ingredientCatalogue: catalogueRow(),
    prompts: changed > 0 ? { value: t("values.changed", { count: changed }) } : {},
  };
}
