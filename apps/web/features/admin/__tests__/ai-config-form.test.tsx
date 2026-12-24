/** AI provider form: turning AI off saves whatever else the form holds. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { AIConfigSchema } from "@norish/config/zod/server-config";

import { setConfigs } from "./admin-config-fake";

const save = vi.fn();

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useAIConfigMutations: () => ({ save, test: vi.fn() }),
  useConfigSecret: () => vi.fn(),
  useAvailableModelsQuery: () => ({ models: [], refusal: null, isLoading: false }),
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const { default: AIConfigForm } = await import("@/features/admin/components/ai/ai-config-form");

const AI = {
  enabled: true,
  provider: "ollama",
  model: "llama",
  endpoint: "http://a:1",
  temperature: 0,
  maxTokens: 10,
  timeoutMs: 10,
};
const saveButton = () => screen.getByRole("button", { name: "save" });

beforeEach(() => {
  save.mockReset().mockResolvedValue({ success: true });
});

describe("AIConfigForm", () => {
  it.each([
    ["no model", { ...AI, model: "" }, () => {}],
    [
      "a half-typed address",
      AI,
      () =>
        fireEvent.change(screen.getByLabelText("endpointUrl"), { target: { value: "http//a" } }),
    ],
    [
      "a negative limit",
      AI,
      () => {
        fireEvent.click(screen.getByRole("button", { name: "advanced" }));
        fireEvent.change(screen.getByLabelText("maxTokens"), { target: { value: "-5" } });
      },
    ],
  ])("turns AI off with %s", async (_, ai_config, type) => {
    setConfigs({ ai_config });
    render(<AIConfigForm />);
    type();
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(saveButton());

    await waitFor(() => expect(save).toHaveBeenCalled());
    const saved = save.mock.calls[0]?.[0];

    expect(saved).toMatchObject({ enabled: false });
    expect(AIConfigSchema.safeParse(saved).success).toBe(true);
  });

  it("does not save AI as on without a model", () => {
    setConfigs({ ai_config: { ...AI, enabled: false, model: "" } });
    render(<AIConfigForm />);
    fireEvent.click(screen.getByRole("switch"));

    expect(saveButton()).toBeDisabled();
  });
});
