import { describe, expect, it } from "vitest";

import type { AISettings } from "../lib/ai-section-state";
import { aiSectionStates, transcriptionState } from "../lib/ai-section-state";

const AI = { enabled: true, provider: "openai", model: "m", apiKey: "k" } as NonNullable<
  AISettings["ai"]
>;
const states = (settings: Partial<AISettings>) => aiSectionStates({ barcodes: true, ...settings });

describe("transcriptionState", () => {
  it.each([
    [undefined, "off"],
    [{ provider: "disabled" }, "off"],
    [{ provider: "groq", model: "m" }, "apiKey"],
    [{ provider: "openai", model: "m" }, "ready"],
    [{ provider: "ollama", model: "m" }, "endpoint"],
    [{ provider: "openai" }, "model"],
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
    for (const id of ["imageGeneration", "recipeImports", "recipeDetails"] as const) {
      expect(result[id]).toEqual({ needs: "aiProvider", fix });
    }
  });

  it("asks for the decision model's key, and counts only icons that can be drawn", () => {
    const result = states({
      ai: { ...AI, automaticIngredients: { cleanUp: true, icon: true } as never },
      decision: { provider: "typesafe" },
    });

    expect(result.decisionModel).toEqual({ needs: "apiKey" });
    expect(result.ingredientCatalogue).toEqual({ value: { key: "automatic", count: 1 } });
  });
});
