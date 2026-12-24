/** Recipe details form: the AI block's enrichment settings, saved with the rest left as stored. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

const save = vi.fn();

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useAIConfigMutations: () => ({ save }),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/features/admin/components/ai/bulk-enrichment-form", () => ({ default: () => null }));

const { default: RecipeDetailsForm } =
  await import("@/features/admin/components/ai/recipe-details-form");

beforeEach(() => {
  // jsdom has no scrolling, which the open list asks for.
  Element.prototype.scrollTo = vi.fn();
  save.mockReset().mockResolvedValue({ success: true });
});

describe("RecipeDetailsForm", () => {
  it("survives a re-render before the settings have been read", () => {
    setConfigs(undefined);
    const { rerender } = render(<RecipeDetailsForm />);

    rerender(<RecipeDetailsForm />);

    expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
  });

  it("saves a chosen kind with the rest of the block as stored", async () => {
    const ai = { enabled: true, provider: "openai", model: "gpt-5-mini" };

    setConfigs({ ai_config: ai });
    render(<RecipeDetailsForm />);
    fireEvent.click(screen.getByRole("button", { name: /automaticEnrichment/ }));
    fireEvent.click(screen.getByRole("option", { name: /automaticEnrichmentKinds\.autoTagging/ }));
    fireEvent.click(screen.getByRole("button", { name: "save", hidden: true }));

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          ...ai,
          automaticEnrichment: expect.objectContaining({ autoTagging: true }),
        })
      )
    );
  });
});
