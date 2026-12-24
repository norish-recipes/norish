// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

import { processVideoRecipe } from "@norish/api/video/processor";

const stored = vi.hoisted(() => ({}) as Record<string, unknown>);
const getProcessor = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("reached the download");
  })
);

vi.mock("@norish/db/repositories/server-config", () => ({
  getConfig: async (key: string) => stored[key] ?? null,
}));
vi.mock("@norish/api/video/processor-factory", () => ({
  VideoProcessorFactory: class {
    registerProcessor() {}
    getProcessor = getProcessor;
  },
}));

const AI = {
  enabled: true,
  provider: "openai",
  model: "m",
  apiKey: "key",
  temperature: 1,
  maxTokens: 1,
};
const importVideo = () => processVideoRecipe("https://youtu.be/a", "recipe-1", [], []);

beforeEach(() => {
  getProcessor.mockClear();
  stored.video_config = { enabled: true };
});

it.each(["apiKey", "model"])("downloads nothing with AI on but without its %s", async (piece) => {
  stored.ai_config = { ...AI, [piece]: "" };

  await expect(importVideo()).rejects.toThrow("AI features are not enabled");
  expect(getProcessor).not.toHaveBeenCalled();
});

it("goes to the download with AI complete", async () => {
  stored.ai_config = AI;

  await expect(importVideo()).rejects.toThrow("reached the download");
});
