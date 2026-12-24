import { describe, expect, it } from "vitest";

import {
  missingAISetting,
  missingImageGenerationSetting,
  missingTranscriptionSetting,
} from "@norish/config/zod/server-config";

describe("what a block still lacks", () => {
  it.each([
    [{ provider: "openai", model: "m" }, "apiKey"],
    [{ provider: "openai", apiKey: "k" }, "model"],
    [{ provider: "ollama", model: "m" }, "endpoint"],
    [{ provider: "generic-openai", endpoint: "http://a", model: "m" }, null],
  ] as const)("AI %o: %s", (config, missing) => {
    expect(missingAISetting(config)).toBe(missing);
  });

  const ai = { provider: "ollama", endpoint: "http://a" };

  it.each([
    [{ provider: "groq", model: "m" }, "apiKey"],
    [{ provider: "ollama" }, "model"],
    [{ provider: "ollama", model: "m" }, null],
    [{ provider: "generic-openai", model: "m" }, "endpoint"],
  ] as const)("transcription %o, borrowing from Ollama: %s", (config, missing) => {
    expect(missingTranscriptionSetting(config, ai)).toBe(missing);
  });

  it.each([
    [{ provider: "google", model: "m" }, "apiKey"],
    [{ provider: "lm-studio", model: "m" }, "endpoint"],
    [{ provider: "ollama" }, "model"],
    [{ provider: "ollama", model: "m" }, null],
  ] as const)("image generation %o, borrowing from Ollama: %s", (config, missing) => {
    expect(missingImageGenerationSetting(config, ai)).toBe(missing);
  });
});
