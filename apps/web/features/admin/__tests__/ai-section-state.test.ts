import { describe, expect, it } from "vitest";

import { AIConfigSchema } from "@norish/config/zod/server-config";

import type { AISettings } from "../lib/ai-section-state";
import { aiSectionStates, transcriptionState } from "../lib/ai-section-state";

const AI = AIConfigSchema.parse({
  enabled: true,
  provider: "openai",
  model: "m",
  apiKey: "k",
  temperature: 0,
  maxTokens: 1,
  timeoutMs: 1,
});
const states = (settings: Partial<AISettings>) => aiSectionStates({ barcodes: true, ...settings });

describe("transcriptionState", () => {
  it.each([
    [undefined, "off"],
    [{ provider: "disabled" }, "off"],
    [{ provider: "groq", model: "m" }, "apiKey"],
    [{ provider: "openai", model: "m" }, "ready"],
    [{ provider: "generic-openai", model: "m" }, "endpoint"],
    // The server runs a blank model as whisper-1.
    [{ provider: "openai" }, "ready"],
  ] as const)("%o: %s", (transcription, state) => {
    expect(transcriptionState(transcription, AI)).toBe(state);
  });
});

describe("aiSectionStates", () => {
  it.each([
    [undefined, { value: { key: "notSetUp" } }, "aiOff"],
    [{ ...AI, enabled: false }, { value: { key: "off" } }, "aiOff"],
    [{ ...AI, apiKey: undefined }, { needs: "apiKey" }, "aiIncomplete"],
  ])("an AI provider that cannot work passes that on: %o", (ai, row, fix) => {
    const result = states({ ai });

    expect(result.ai).toEqual(row);
    for (const id of ["imageGeneration", "recipeDetails"] as const) {
      expect(result[id]).toEqual({ needs: "aiProvider", fixes: [fix] });
    }
  });

  it("asks for the decision model's key", () => {
    expect(states({ ai: AI, decision: { provider: "typesafe" } }).decisionModel).toEqual({
      needs: "apiKey",
    });
  });

  it.each([
    [undefined, 0],
    [{ provider: "disabled" }, 0],
    [{ provider: "openai" }, 0],
    [{ provider: "openai", model: "gpt-image-1" }, 1],
  ] as const)("counts drawing only where the server draws: %o", (image, drawn) => {
    const ai = {
      ...AI,
      automaticEnrichment: { ...AI.automaticEnrichment, imageGeneration: true },
      automaticIngredients: { ...AI.automaticIngredients, cleanUp: true, icon: true },
    };
    const result = states({ ai, image });

    // Allergy detection and ingredient clean-up run by themselves.
    expect(result.recipeDetails).toEqual({ value: { key: "automatic", count: 1 + drawn } });
    expect(result.ingredientCatalogue).toEqual({ value: { key: "automatic", count: 1 + drawn } });
  });

  it("names both of what keeps videos unsaved, while AI is on and incomplete", () => {
    expect(states({ ai: { ...AI, apiKey: undefined } }).recipeImports).toEqual({
      needs: "aiProvider",
      fixes: ["aiIncomplete", "videosOff"],
    });
  });
});
