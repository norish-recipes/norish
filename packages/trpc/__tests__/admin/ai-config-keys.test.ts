// @vitest-environment node
/**
 * An omitted key keeps the stored one and an empty key removes it, so a block with
 * nothing of its own falls back to the AI key, as its field promises.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SetConfigOptions } from "@norish/db/repositories/server-config";
import { aiConfigProcedures } from "@norish/trpc/routers/admin/ai-config";

import { getConfig, resetServerConfigMocks, setConfig } from "../mocks/server-config";
import { isUserServerAdmin } from "../mocks/users";
import { createMockAdminContext, createMockAdminUser } from "./test-utils";

vi.mock("@norish/db/repositories/users", () => import("../mocks/users"));
vi.mock("@norish/db/repositories/server-config", () => import("../mocks/server-config"));
const listTranscriptionModels = vi.hoisted(() => vi.fn(async () => []));

vi.mock("@norish/shared-server/ai/providers/listing", () => ({
  listModels: vi.fn(),
  listTranscriptionModels,
  ModelListingError: class ModelListingError extends Error {},
}));
vi.mock("@norish/shared-server/ai/prompts/loader", () => ({ getEffectivePrompts: vi.fn() }));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const TRANSCRIPTION = { provider: "groq" as const, model: "whisper-large-v3" };
const IMAGE = { provider: "openai" as const, model: "gpt-image-1" };

const caller = () =>
  aiConfigProcedures.createCaller(createMockAdminContext(createMockAdminUser()) as never);
const dropped = () =>
  ((setConfig.mock.calls[0] as unknown[])[4] as SetConfigOptions | undefined)?.dropSecrets;

beforeEach(() => {
  resetServerConfigMocks();
  isUserServerAdmin.mockResolvedValue(true);
});

describe("updateTranscriptionConfig", () => {
  beforeEach(() => getConfig.mockResolvedValue(TRANSCRIPTION));

  it("removes the stored transcription key when the save sends an empty one", async () => {
    await caller().updateTranscriptionConfig({ ...TRANSCRIPTION, apiKey: "" });

    expect(dropped()).toContain("apiKey");
  });

  it.each([undefined, "new-key"])("keeps or replaces it for %s", async (apiKey) => {
    await caller().updateTranscriptionConfig({ ...TRANSCRIPTION, apiKey });

    expect(dropped()).not.toContain("apiKey");
  });

  it("forgets the key of the provider it leaves", async () => {
    await caller().updateTranscriptionConfig({ provider: "openai", model: "whisper-1" });

    expect(dropped()).toContain("apiKey");
  });
});

/** What is stored, by config key. */
const stored = (blocks: Record<string, unknown>) =>
  getConfig.mockImplementation((key: string) => Promise.resolve(blocks[key] ?? null));

const AI = {
  enabled: true,
  provider: "openai",
  model: "gpt-6-luna",
  apiKey: "ai-key",
  temperature: 1,
  maxTokens: 1000,
};

describe("aiKeyRejections", () => {
  const missing = [{ block: "transcription_config", reason: "missing" }];

  it.each([
    ["another provider's AI key", TRANSCRIPTION, missing],
    ["a key of its own", { ...TRANSCRIPTION, apiKey: "groq-key" }, []],
    ["the same provider's AI key", { provider: "openai", model: "whisper-1" }, []],
    ["the same provider's AI block, without a key", { provider: "mistral" }, missing, "mistral"],
    ["a local provider, which needs none", { provider: "generic-openai" }, []],
    ["transcription off", { provider: "disabled" }, []],
    ["nothing stored", null, []],
  ])(
    "says whether transcription lacks a key, with %s",
    async (_, transcription, expected, keylessAI?: string) => {
      stored({
        ai_config: keylessAI ? { ...AI, provider: keylessAI, apiKey: undefined } : AI,
        transcription_config: transcription,
      });

      await expect(caller().aiKeyRejections()).resolves.toEqual(expected);
    }
  );
});

describe("a save of a block with a key", () => {
  it.each([
    ["updateAIConfig", AI],
    ["updateDecisionConfig", { provider: "typesafe" }],
  ] as const)("%s keeps an omitted key and removes an empty one", async (save, block) => {
    const { apiKey: _, ...keyless } = { apiKey: "", ...block };

    getConfig.mockResolvedValue(block);
    await caller()[save](keyless as never);
    expect(dropped()).not.toContain("apiKey");

    setConfig.mockClear();
    await caller()[save]({ ...keyless, apiKey: "" } as never);
    expect(dropped()).toContain("apiKey");
  });
});

describe("listAvailableTranscriptionModels", () => {
  it.each([
    ["groq", "groq-key"],
    ["openai", "ai-key"],
    ["mistral", undefined],
  ] as const)("asks %s with the key it issued: %s", async (provider, apiKey) => {
    stored({ ai_config: AI, transcription_config: { ...TRANSCRIPTION, apiKey: "groq-key" } });

    await caller().listAvailableTranscriptionModels({ provider });

    expect(listTranscriptionModels).toHaveBeenLastCalledWith(
      provider,
      expect.objectContaining({ apiKey })
    );
  });
});

describe("updateImageGenerationConfig", () => {
  beforeEach(() => getConfig.mockResolvedValue(IMAGE));

  it("removes the stored key when the save sends an empty one", async () => {
    await caller().updateImageGenerationConfig({ ...IMAGE, apiKey: "" });

    expect(dropped()).toContain("apiKey");
  });

  it("keeps it when the save omits it", async () => {
    await caller().updateImageGenerationConfig(IMAGE);

    expect(dropped()).not.toContain("apiKey");
  });
});
