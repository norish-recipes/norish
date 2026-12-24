// @vitest-environment node
/**
 * The rule, the server's refusal, the connection Test and the admin row give one answer, for every
 * provider, every missing piece and every state of the AI block a key or endpoint may come from.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";

import type { AIConfig } from "@norish/config/zod/server-config";
import { testAIEndpoint } from "@norish/auth/connection-tests";
import {
  AIConfigSchema,
  AIProviderSchema,
  IMAGE_GENERATION_PROVIDERS_ENABLED,
  missingAISetting,
  missingImageGenerationSetting,
  missingTranscriptionSetting,
  TRANSCRIPTION_PROVIDERS_ENABLED,
} from "@norish/config/zod/server-config";
import {
  generateImage,
  generateStructured,
  transcribe,
} from "@norish/shared-server/ai/runtime/runtime";
import {
  isAIEnabled,
  isImageGenerationConfigured,
  isTranscriptionConfigured,
} from "@norish/shared-server/config/server-config-loader";

import { aiSectionStates } from "../lib/ai-section-state";

const stored = vi.hoisted(() => ({}) as Record<string, unknown>);
/** Any provider client the server built, or any address the Test asked. */
const reached = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("reached");
  })
);

vi.mock("@norish/db/repositories/server-config", () => ({
  getConfig: async (key: string) => stored[key] ?? null,
}));
vi.mock("@norish/shared-server/logger", () => {
  const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  return { aiLogger: logger, serverLogger: logger, createLogger: () => logger };
});
vi.mock("@norish/shared-server/ai/prompts/loader", () => ({
  loadPrompt: async () => "",
  fillPrompt: (prompt: string) => prompt,
}));
vi.mock("@norish/shared-server/ai/runtime/providers", async (original) => ({
  ...(await original<object>()),
  createModelsFromConfig: reached,
  createImageModelFromConfig: reached,
  createTranscriptionModel: reached,
  createGenericTranscriptionClient: reached,
  requestOllamaTranscription: reached,
}));

beforeEach(() => {
  vi.stubGlobal("fetch", reached);
});

const OWN = [
  { apiKey: undefined, endpoint: undefined },
  { apiKey: "key", endpoint: undefined },
  { apiKey: "key", endpoint: "" },
  { apiKey: "key", endpoint: "  " },
  { apiKey: undefined, endpoint: "http://own:1" },
  { apiKey: "key", endpoint: "http://own:1" },
].flatMap((own) => [undefined, " ", "m"].map((model) => ({ ...own, model })));

const settings = { temperature: 0, maxTokens: 1 };
const aiOn = (provider: AIConfig["provider"], rest: object = {}) =>
  AIConfigSchema.parse({ ...settings, enabled: true, provider, model: "m", ...rest });
const complete = { apiKey: "ai-key", endpoint: "http://ai:1" };

/** The AI blocks a block on `provider` may meet: what it borrows, off, incomplete, or another's. */
const aiBlocks = (provider: AIConfig["provider"]) => ({
  none: undefined,
  same: aiOn(provider, complete),
  "same, off": aiOn(provider, { ...complete, enabled: false }),
  "same, no key": aiOn(provider, { ...complete, apiKey: undefined }),
  "same, no endpoint": aiOn(provider, { ...complete, endpoint: undefined }),
  "same, no model": aiOn(provider, { ...complete, model: "" }),
  another: aiOn(provider === "anthropic" ? "openai" : "anthropic", complete),
  "another, incomplete": aiOn(provider === "anthropic" ? "openai" : "anthropic"),
});

/** A block as the admin rows receive it: its key hidden, as `maskSensitiveFields` does. */
const masked = <T extends { apiKey?: string }>(block: T | undefined) =>
  block?.apiKey ? { ...block, apiKey: "••••••••" } : block;

/** What the server says is missing, null once it reached for the provider. */
async function refusal(request: () => Promise<unknown>) {
  reached.mockClear();
  const answer = await request().catch((error: unknown) => error);

  if (reached.mock.calls.length > 0) return null;
  const said = answer instanceof Error ? answer.message : (answer as { error?: string })?.error;

  if (/^No API key/.test(said ?? "")) return "apiKey";
  if (/^No endpoint/.test(said ?? "")) return "endpoint";
  if (/^No model/.test(said ?? "")) return "model";
  if (/^No AI provider|^AI features are disabled/.test(said ?? "")) return "aiProvider";

  return `${said}`;
}

it.each(AIProviderSchema.options)("AI on %s", async (provider) => {
  for (const own of OWN) {
    const config = { ...aiOn(provider), ...own, model: own.model ?? "" };
    const missing = missingAISetting(config);

    stored.ai_config = config;
    const answers = {
      server: await refusal(() =>
        generateStructured({ prompt: "auto-tagging", schema: z.object({}) })
      ),
      test: await refusal(() => testAIEndpoint(config)),
      ready: await isAIEnabled(),
      row: aiSectionStates({ ai: masked(config), barcodes: true }).ai.needs ?? null,
    };

    expect(answers, JSON.stringify(own)).toEqual({
      server: missing,
      // The Test asks for the key and the address; the model may be picked after it.
      test: missing === "model" ? null : missing,
      ready: missing === null,
      row: missing,
    });
  }
});

it("refuses AI while it is off, whatever it lacks", async () => {
  for (const config of [undefined, { ...aiOn("openai", complete), enabled: false }]) {
    stored.ai_config = config;

    expect(
      await refusal(() => generateStructured({ prompt: "auto-tagging", schema: z.object({}) }))
    ).toBe("aiProvider");
    expect(await isAIEnabled()).toBe(false);
    expect(aiSectionStates({ ai: masked(config), barcodes: true }).recipeDetails.needs).toBe(
      "aiProvider"
    );
  }
});

const perAIBlock = <P extends AIConfig["provider"]>(providers: readonly P[]) =>
  providers.flatMap((provider) =>
    Object.entries(aiBlocks(provider)).map(([name, ai]) => ({ provider, name, ai }))
  );

it.each(perAIBlock(TRANSCRIPTION_PROVIDERS_ENABLED))(
  "transcription on $provider, AI $name",
  async ({ provider, ai }) => {
    for (const own of OWN) {
      const transcription = { provider, ...own };
      const missing = missingTranscriptionSetting(transcription, ai);

      Object.assign(stored, { ai_config: ai, transcription_config: transcription });
      const answers = {
        server: await refusal(() => transcribe(__filename)),
        ready: await isTranscriptionConfigured(),
        row:
          aiSectionStates({
            ai: masked(ai),
            transcription: masked(transcription),
            barcodes: true,
          }).transcription.needs ?? null,
      };

      expect(answers, JSON.stringify(own)).toEqual({
        server: missing,
        ready: missing === null,
        row: missing,
      });
    }
  }
);

it.each(perAIBlock(IMAGE_GENERATION_PROVIDERS_ENABLED))(
  "image generation on $provider, AI $name",
  async ({ provider, ai }) => {
    for (const own of OWN) {
      const image = { provider, ...own };
      const missing = missingImageGenerationSetting(image, ai);

      Object.assign(stored, { ai_config: ai, image_generation_config: image });
      const answers = {
        server: await refusal(() => generateImage({ prompt: "image-generation-style" })),
        ready: await isImageGenerationConfigured(),
        row:
          aiSectionStates({ ai: masked(ai), image: masked(image), barcodes: true }).imageGeneration
            .needs ?? null,
      };

      expect(answers, JSON.stringify(own)).toEqual({
        server: missing,
        ready: missing === null,
        row: missing,
      });
    }
  }
);
