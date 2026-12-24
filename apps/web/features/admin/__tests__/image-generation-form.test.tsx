/**
 * Image Generation form: clearing the stored key is a change Save can send, and the AI provider's
 * own provider is said to use its key.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

const listModels = vi.hoisted(() => vi.fn());

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useImageGenerationConfigMutation: () => () => Promise.resolve(),
  useConfigSecret: () => () => Promise.resolve(null),
  useAvailableModelsQuery: (query: unknown) => {
    listModels(query);

    return { models: [], refusal: null, isLoading: false };
  },
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const { default: ImageGenerationForm } =
  await import("@/features/admin/components/ai/image-generation-form");

describe("ImageGenerationForm", () => {
  it("enables Save once the stored key is cleared", () => {
    setConfigs({
      image_generation_config: { provider: "openai", model: "gpt-image-1", apiKey: "••••" },
      ai_config: { enabled: false },
    });
    render(<ImageGenerationForm />);
    expect(screen.getByRole("button", { name: "save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "clear" }));

    expect(screen.getByRole("button", { name: "save" })).toBeEnabled();
  });

  it("says the AI provider's key is used, until another is asked for", () => {
    setConfigs({
      image_generation_config: { provider: "openai", model: "gpt-image-1" },
      ai_config: { enabled: true, provider: "openai", apiKey: "••••" },
    });
    render(<ImageGenerationForm />);
    expect(screen.getByText("sharedKey")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "useAnotherKey" }));

    expect(screen.getByLabelText("apiKey")).toBeInTheDocument();
  });

  it("does not tell a generic endpoint, which may need no key, that it needs one", () => {
    setConfigs({
      image_generation_config: { provider: "generic-openai", model: "sdxl" },
      ai_config: { provider: "openai", apiKey: "••••" },
    });
    render(<ImageGenerationForm />);

    expect(screen.getByLabelText("apiKey")).toBeInTheDocument();
    expect(screen.queryByText("ownKey")).not.toBeInTheDocument();
  });

  it("claims no key for Ollama, only the endpoint it borrows", () => {
    setConfigs({
      image_generation_config: { provider: "ollama", model: "flux" },
      ai_config: { enabled: true, provider: "ollama", apiKey: "••••", endpoint: "http://a:1" },
    });
    render(<ImageGenerationForm />);

    expect(screen.queryByText("sharedKey")).not.toBeInTheDocument();
    expect(screen.getByText("sharedEndpoint")).toBeInTheDocument();
  });

  it.each([
    ["a key and no model, AI off", { provider: "openai", apiKey: "••••" }, {}, true],
    ["no key", { provider: "openai" }, {}, false],
    ["Azure's key without its URL", { provider: "azure", apiKey: "••••" }, {}, false],
    [
      "the AI provider's Ollama, which has no URL",
      { provider: "ollama" },
      { provider: "ollama" },
      false,
    ],
    ["a URL of spaces", { provider: "ollama", endpoint: "  " }, {}, false],
  ])("asks for the models only when the rule allows: %s", (_how, image, ai, asks) => {
    setConfigs({ image_generation_config: image, ai_config: { enabled: false, ...ai } });
    listModels.mockClear();
    render(<ImageGenerationForm />);

    expect(listModels.mock.calls.some(([query]) => query !== null)).toBe(asks);
  });
});
