// @vitest-environment node
import { expect, it, vi } from "vitest";

import { permissionsProcedures } from "../../src/routers/permissions/permissions";
import { createMockAuthedContext, createMockCallerContext } from "../calendar/test-utils";

const stored = vi.hoisted(() => ({}) as Record<string, unknown>);

vi.mock("@norish/db/repositories/server-config", () => ({
  getConfig: async (key: string) => stored[key] ?? null,
  getRecipePermissionPolicy: async () => ({}),
}));
vi.mock("@norish/db", () => ({ isUserServerAdmin: async () => false }));
vi.mock("@norish/db/repositories/household-shares", () => ({
  getHouseholdsSharingWith: async () => [],
}));
vi.mock("@norish/db/repositories/recipes", () => ({ recipeSharers: async () => [] }));

const AI = {
  enabled: true,
  provider: "openai",
  model: "gpt-6-luna",
  apiKey: "ai-key",
  temperature: 1,
  maxTokens: 1000,
};

async function permissions(ai: unknown, transcription: unknown = null) {
  Object.assign(stored, { ai_config: ai, transcription_config: transcription });

  return permissionsProcedures
    .createCaller(createMockCallerContext(createMockAuthedContext()))
    .get();
}

it.each([
  ["on with all it needs", AI, true],
  ["off", { ...AI, enabled: false }, false],
  ["on with no key", { ...AI, apiKey: undefined }, false],
  ["on with no model", { ...AI, model: "" }, false],
  ["on with no endpoint", { ...AI, provider: "ollama" }, false],
  ["never set up", null, false],
])("answers whether AI can read, with AI %s", async (_how, ai, can) => {
  await expect(permissions(ai)).resolves.toMatchObject({
    canReadPhotos: can,
    canReadPhrases: can,
    isAIEnabled: ai?.enabled ?? false,
  });
});

it.each([
  ["off", { provider: "disabled" }, false],
  ["without a key", { provider: "groq" }, false],
  ["without a model, which only OpenAI runs", { provider: "openai", apiKey: "key" }, true],
  ["without the model it needs", { provider: "groq", apiKey: "key" }, false],
  ["ready", { provider: "openai", model: "whisper-1" }, true],
  ["never set up", null, false],
])("answers canTranscribe with transcription %s", async (_how, transcription, can) => {
  await expect(permissions(AI, transcription)).resolves.toMatchObject({ canTranscribe: can });
});
