/** What each section under AI & processing can do with the saved settings; no words, so no copy. */

import type {
  AIConfig,
  DecisionConfig,
  ImageGenerationConfig,
  MissingSetting,
  TranscriptionConfig,
  VideoConfig,
} from "@norish/config/zod/server-config";
import {
  DEFAULT_AUTOMATIC_ENRICHMENT,
  DEFAULT_AUTOMATIC_INGREDIENTS,
  DEFAULT_DECISION_MODEL,
  isDecisionConfigValid,
  isImageGenerationConfigValid,
  missingAISetting,
  missingImageGenerationSetting,
  missingTranscriptionSetting,
} from "@norish/config/zod/server-config";

export type AISectionId =
  | "ai"
  | "transcription"
  | "imageGeneration"
  | "decisionModel"
  | "recipeImports"
  | "recipeDetails"
  | "ingredientCatalogue"
  | "prompts";

export interface SectionState {
  value?:
    | { key: "off" | "notSetUp" | "videosOn" | "videosOff" | "barcodesOn" | "barcodesOff" }
    | { key: "automatic" | "changed"; count: number }
    | { key: "provider"; model?: string };
  needs?: MissingSetting | "aiProvider" | "transcription";
  /** Each thing in the way, with a button to where it is set. */
  fixes?: ("aiOff" | "aiIncomplete" | "videosOff" | "videosIncomplete")[];
}

export interface AISettings {
  ai?: AIConfig;
  video?: VideoConfig;
  transcription?: TranscriptionConfig;
  image?: ImageGenerationConfig;
  decision?: DecisionConfig;
  changedPrompts?: number;
  barcodes: boolean;
}

export function transcriptionState(
  transcription: TranscriptionConfig | undefined,
  ai: AIConfig | undefined
): "off" | MissingSetting | "ready" {
  if (!transcription || transcription.provider === "disabled") return "off";
  const { provider } = transcription;

  return missingTranscriptionSetting({ ...transcription, provider }, ai) ?? "ready";
}

export function aiSectionStates(settings: AISettings): Record<AISectionId, SectionState> {
  const { ai, video, transcription, image, decision, barcodes } = settings;
  const off: SectionState = { value: { key: "off" } };
  const aiMissing = ai?.enabled ? missingAISetting(ai) : null;
  // The one rule for every section that needs the AI provider.
  const needsAI: SectionState | null =
    ai?.enabled && !aiMissing
      ? null
      : { needs: "aiProvider", fixes: [ai?.enabled ? "aiIncomplete" : "aiOff"] };
  const speech = transcriptionState(transcription, ai);
  // The server draws only for a complete block.
  const canDraw = isImageGenerationConfigValid(image, ai);

  const aiRow = (): SectionState => {
    if (!ai?.enabled) return ai?.apiKey || ai?.endpoint ? off : { value: { key: "notSetUp" } };

    return aiMissing ? { needs: aiMissing } : { value: { key: "provider", model: ai.model } };
  };

  const transcriptionRow = (): SectionState => {
    if (speech === "off") return off;

    return speech === "ready" ? { value: { key: "provider" } } : { needs: speech };
  };

  const imageRow = (): SectionState => {
    if (needsAI) return needsAI;
    if (!image || image.provider === "disabled") return off;
    const missing = missingImageGenerationSetting(image, ai);

    return missing ? { needs: missing } : { value: { key: "provider", model: image.model } };
  };

  const decisionRow = (): SectionState => {
    if (!decision || decision.provider === "disabled") return off;
    if (!isDecisionConfigValid(decision)) return { needs: "apiKey" };

    return { value: { key: "provider", model: decision.model ?? DEFAULT_DECISION_MODEL } };
  };

  const importsRow = (): SectionState => {
    const speechFix = speech === "off" ? "videosOff" : "videosIncomplete";

    // With AI on, its switch still moves, so transcription can block the save as well.
    if (needsAI) {
      return ai?.enabled && speech !== "ready"
        ? { ...needsAI, fixes: ["aiIncomplete", speechFix] }
        : needsAI;
    }
    if (speech === "ready") return { value: { key: video?.enabled ? "videosOn" : "videosOff" } };

    return { needs: "transcription", fixes: [speechFix] };
  };

  const detailsRow = (): SectionState => {
    if (needsAI) return needsAI;
    const kinds = ai?.automaticEnrichment ?? DEFAULT_AUTOMATIC_ENRICHMENT;

    const count = Object.entries(kinds).filter(
      ([kind, on]) => on && (kind !== "imageGeneration" || canDraw)
    ).length;

    return { value: { key: "automatic", count } };
  };

  // Barcodes work without AI, so the row still says whether they are on.
  const catalogueRow = (): SectionState => {
    if (needsAI) return { ...needsAI, value: { key: barcodes ? "barcodesOn" : "barcodesOff" } };
    const kinds = ai?.automaticIngredients ?? DEFAULT_AUTOMATIC_INGREDIENTS;
    const count = Object.entries(kinds).filter(
      ([kind, on]) => on && (kind !== "icon" || canDraw)
    ).length;

    return { value: { key: "automatic", count } };
  };

  const changed = settings.changedPrompts ?? 0;

  return {
    ai: aiRow(),
    transcription: transcriptionRow(),
    imageGeneration: imageRow(),
    decisionModel: decisionRow(),
    recipeImports: importsRow(),
    recipeDetails: detailsRow(),
    ingredientCatalogue: catalogueRow(),
    prompts: changed > 0 ? { value: { key: "changed", count: changed } } : {},
  };
}
