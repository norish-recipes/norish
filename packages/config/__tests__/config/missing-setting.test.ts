import { describe, expect, it } from "vitest";

import {
  areVideoImportsOn,
  missingAISetting,
  missingImageGenerationSetting,
  missingTranscriptionSetting,
  resolveProviderSettings,
} from "@norish/config/zod/server-config";

describe("what a block still lacks", () => {
  it.each([
    [{ provider: "openai", model: "m" }, "apiKey"],
    [{ provider: "openai", apiKey: "k" }, "model"],
    [{ provider: "ollama", model: "m" }, "endpoint"],
    [{ provider: "generic-openai", endpoint: "http://a", model: "m" }, null],
    [{ provider: "lm-studio", endpoint: "http://a", model: "m" }, null],
    [{ provider: "azure", apiKey: "k", model: "m" }, "endpoint"],
    [{ provider: "azure", endpoint: "http://a", model: "m" }, "apiKey"],
    [{ provider: "azure", endpoint: "http://a", apiKey: "k", model: "m" }, null],
  ] as const)("AI %o: %s", (config, missing) => {
    expect(missingAISetting(config)).toBe(missing);
  });

  const ai = { enabled: true, provider: "ollama", endpoint: "http://a", model: "m" } as const;

  it.each([
    [{ provider: "groq", model: "m" }, "apiKey"],
    // A blank model runs as whisper-1, which only OpenAI and a compatible endpoint can serve.
    [{ provider: "ollama" }, "model"],
    [{ provider: "openai", apiKey: "k" }, null],
    [{ provider: "groq", apiKey: "k" }, "model"],
    [{ provider: "mistral", apiKey: "k", model: " " }, "model"],
    [{ provider: "azure", apiKey: "k", endpoint: "http://b" }, "model"],
    [{ provider: "generic-openai", model: "m" }, "endpoint"],
    [{ provider: "generic-openai", endpoint: "  ", model: "m" }, "endpoint"],
    [{ provider: "generic-openai", endpoint: "http://b" }, null],
    [{ provider: "azure", apiKey: "k" }, "endpoint"],
    [{ provider: "azure", endpoint: "http://b" }, "apiKey"],
  ] as const)("transcription %o, borrowing from Ollama: %s", (config, missing) => {
    expect(missingTranscriptionSetting(config, ai)).toBe(missing);
  });

  it.each([
    [{ provider: "google", model: "m" }, "apiKey"],
    [{ provider: "lm-studio", model: "m" }, "endpoint"],
    [{ provider: "ollama" }, "model"],
    [{ provider: "ollama", model: "m" }, null],
    [{ provider: "ollama", endpoint: "  ", model: "m" }, null],
    [{ provider: "lm-studio", endpoint: "  ", model: "m" }, "endpoint"],
    [{ provider: "azure", apiKey: "k", model: "m" }, "endpoint"],
    [{ provider: "azure", apiKey: "k", endpoint: "http://b", model: "m" }, null],
    [{ provider: "generic-openai", model: "m" }, "endpoint"],
  ] as const)("image generation %o, borrowing from Ollama: %s", (config, missing) => {
    expect(missingImageGenerationSetting(config, ai)).toBe(missing);
  });

  it("asks Ollama on the server itself for a transcript when no URL is saved", () => {
    expect(missingTranscriptionSetting({ provider: "ollama", model: "m" }, null)).toBeNull();
  });

  it.each([
    ["the same, with a key", { provider: "openai", apiKey: "ai" }, "ai", null, null],
    ["the same, without one", { provider: "openai" }, undefined, "apiKey", "aiProvider"],
    ["another", { provider: "google", apiKey: "ai" }, undefined, "apiKey", "apiKey"],
    ["never set up", null, undefined, "apiKey", "aiProvider"],
  ] as const)(
    "borrows a cloud key only from the same provider: AI %s",
    (_, from, apiKey, transcription, image) => {
      const block = { provider: "openai", model: "m" } as const;
      const aiBlock = from && { enabled: true, model: "m", ...from };

      expect(resolveProviderSettings(block, from).apiKey).toBe(apiKey);
      expect(missingTranscriptionSetting(block, from)).toBe(transcription);
      expect(missingImageGenerationSetting(block, aiBlock)).toBe(image);
    }
  );

  it.each([
    ["off", { ...ai, enabled: false }],
    ["incomplete", { ...ai, endpoint: undefined }],
  ])("draws only while AI can answer: AI %s", (_, aiBlock) => {
    const complete = { provider: "openai", model: "m", apiKey: "k" } as const;

    expect(missingImageGenerationSetting(complete, ai)).toBeNull();
    expect(missingImageGenerationSetting(complete, aiBlock)).toBe("aiProvider");
  });

  it("never hands Ollama a key, only the endpoint", () => {
    expect(resolveProviderSettings({ provider: "ollama" }, { ...ai, apiKey: "left-over" })).toEqual(
      { endpoint: "http://a", apiKey: undefined }
    );
  });

  it.each([
    [true, true, true],
    [false, true, false],
    [true, false, false],
  ])("AI %s and video %s: video imports %s", (aiOn, videoOn, on) => {
    expect(areVideoImportsOn({ enabled: aiOn }, { enabled: videoOn })).toBe(on);
  });
});
