// @vitest-environment node
/**
 * An omitted key keeps the stored one and an empty key removes it, so a block with
 * nothing of its own falls back to the AI key, as its field promises.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SetConfigOptions } from "@norish/db/repositories/server-config";
import {
  forgetKeyRejection,
  noteKeyRejection,
} from "@norish/shared-server/ai/runtime/key-rejections";
import { aiConfigProcedures } from "@norish/trpc/routers/admin/ai-config";

import { createMockCallerContext } from "../calendar/test-utils";
import { testAIEndpoint } from "../mocks/connection-tests";
import { getConfig, resetServerConfigMocks, setConfig } from "../mocks/server-config";
import { isUserServerAdmin } from "../mocks/users";
import { createMockAdminContext } from "./test-utils";

vi.mock("@norish/db/repositories/users", () => import("../mocks/users"));
vi.mock("@norish/db/repositories/server-config", () => import("../mocks/server-config"));
vi.mock("@norish/auth/connection-tests", () => import("../mocks/connection-tests"));
const listTranscriptionModels = vi.hoisted(() => vi.fn(async () => []));

vi.mock("@norish/shared-server/ai/providers/listing", () => ({
  listModels: vi.fn(),
  listTranscriptionModels,
  ModelListingError: class ModelListingError extends Error {},
}));
vi.mock("@norish/shared-server/ai/runtime/errors", async (original) => ({
  ...(await original<object>()),
  isCredentialRejection: () => true,
}));
vi.mock("@norish/shared-server/config/server-config-loader", async (original) => ({
  ...(await original<object>()),
  getRecipePermissionPolicy: async () => ({}),
}));
const publish = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-server/realtime/permissions", () => ({ permissions: { publish } }));
vi.mock("@norish/shared-server/ai/prompts/loader", () => ({ getEffectivePrompts: vi.fn() }));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const TRANSCRIPTION = { provider: "groq" as const, model: "whisper-large-v3" };
const IMAGE = { provider: "openai" as const, model: "gpt-image-1" };

const caller = () =>
  aiConfigProcedures.createCaller(createMockCallerContext(createMockAdminContext()));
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
  provider: "openai" as const,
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

describe("an AI save, on the notes of the blocks that borrow from it", () => {
  const LOCAL = {
    ...AI,
    provider: "generic-openai" as const,
    endpoint: "http://old",
    apiKey: undefined,
  };
  const groq = { ...AI, provider: "groq" };

  it.each([
    ["transcription_config", "a new key for the one it borrows", { provider: "openai" }, AI, true],
    ["image_generation_config", "a new key for the one it borrows", IMAGE, AI, true],
    ["transcription_config", "a move to its provider", { provider: "openai" }, groq, true],
    ["transcription_config", "a key of its own", { provider: "openai", apiKey: "own" }, AI, false],
    ["image_generation_config", "a key of its own", { ...IMAGE, apiKey: "own" }, AI, false],
    ["image_generation_config", "another provider", { ...IMAGE, provider: "google" }, AI, false],
  ] as const)("%s, with %s", async (block, _, config, storedAI, forgotten) => {
    noteKeyRejection(block, new Error("401"), true);
    stored({ ai_config: storedAI, [block]: config });
    await caller().updateAIConfig({ ...AI, apiKey: "new" });
    // Read against settings that always have a key, so only the note decides.
    stored({ transcription_config: { ...TRANSCRIPTION, apiKey: "groq-key" } });

    const left = await caller().aiKeyRejections();

    forgetKeyRejection(block);
    expect(left).toHaveLength(forgotten ? 0 : 1);
  });

  it("forgets a missing key when the borrowed endpoint is corrected", async () => {
    noteKeyRejection("transcription_config", new Error("401"), false);
    stored({ ai_config: LOCAL, transcription_config: { provider: "generic-openai" } });
    await expect(caller().aiKeyRejections()).resolves.toHaveLength(1);

    await caller().updateAIConfig({ ...LOCAL, endpoint: "http://new" });

    const left = await caller().aiKeyRejections();

    forgetKeyRejection("transcription_config");
    expect(left).toEqual([]);
  });
});

describe("a save of a block with a key", () => {
  const DECISION = { provider: "typesafe" as const };

  it.each([
    ["AI", AI, (apiKey?: string) => caller().updateAIConfig({ ...AI, apiKey })],
    [
      "Decision Model",
      DECISION,
      (apiKey?: string) => caller().updateDecisionConfig({ ...DECISION, apiKey }),
    ],
  ])("%s: keeps an omitted key and removes an empty one", async (_, block, save) => {
    getConfig.mockResolvedValue(block);
    await save();
    expect(dropped()).not.toContain("apiKey");

    setConfig.mockClear();
    await save("");
    expect(dropped()).toContain("apiKey");
  });
});

describe("turning AI off", () => {
  it.each([
    [false, "resolves"],
    [true, "rejects"],
  ] as const)("a blank model with AI on %s %s", async (enabled, outcome) => {
    const saved = expect(caller().updateAIConfig({ ...AI, enabled, model: "" }));

    if (outcome === "resolves") await saved.resolves.toEqual({ success: true });
    else await saved.rejects.toThrow("Model is required");
  });
});

describe("testAIEndpoint", () => {
  it("uses the stored key only for the provider it was saved with", async () => {
    stored({ ai_config: AI });
    await caller().testAIEndpoint({ provider: "openai", model: "m" });
    await caller().testAIEndpoint({ provider: "groq", model: "m" });

    expect(testAIEndpoint.mock.calls).toEqual([
      [{ provider: "openai", model: "m", apiKey: "ai-key" }],
      [{ provider: "groq", model: "m", apiKey: undefined }],
    ]);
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

describe("open apps are told to reread what they may ask for", () => {
  it.each([
    ["AI", AI, () => caller().updateAIConfig({ ...AI, apiKey: "new" })],
    [
      "transcription",
      TRANSCRIPTION,
      () => caller().updateTranscriptionConfig({ ...TRANSCRIPTION, apiKey: "new" }),
    ],
    ["image generation", IMAGE, () => caller().updateImageGenerationConfig(IMAGE)],
  ])("after a save of %s, with AI as on as before", async (_, block, save) => {
    publish.mockClear();
    getConfig.mockResolvedValue(block);

    await save();

    expect(publish).toHaveBeenCalledWith("policyUpdated", expect.anything(), undefined);
  });
});
