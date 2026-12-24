// @vitest-environment node
/** An image import's failure, through the real runtime; only the provider's answer is made up. */
import { expect, it, vi } from "vitest";

import { extractRecipeFromImages } from "@norish/api/parser/image-extraction";
import { isImageRefusal } from "@norish/shared-server/ai/runtime/errors";

const provider = vi.hoisted(() => ({ message: "" }));

vi.mock("@norish/shared-server/ai/runtime/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/ai/runtime/transport")>()),
  createFetchWithTimeout: () => async () =>
    Response.json({ error: { message: provider.message } }, { status: 400 }),
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getAIConfig: async () => ({
    enabled: true,
    provider: "openai",
    apiKey: "key",
    model: "test-model",
    temperature: 0,
    maxTokens: 100,
    timeoutMs: 5000,
  }),
  getPrompts: async () => ({}),
}));

// The worker publishes this message as the reason, and the job monitor shows it.
it.each([
  ["Could not process image", false],
  ["Image input is not enabled for this model", true],
])("fails an import with the provider's own reason: %s", async (message, refusesImages) => {
  provider.message = message;
  const files = [{ data: "aGk=", mimeType: "image/jpeg", filename: "a.jpg" }];
  const failure = await extractRecipeFromImages("recipe", files, []).catch((error) => error);

  expect(failure).toMatchObject({ message, retryable: false });
  expect(isImageRefusal(failure)).toBe(refusesImages);
});
