/**
 * The AI & processing card: three groups of sections, what each closed row says from the saved
 * settings, and the link to a section.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
}));
vi.mock("@/hooks/use-ai-key-rejections", () => ({
  useAIKeyRejections: () => ({ title: "A key was refused", description: "Transcription" }),
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { count?: number }) =>
    values?.count === undefined ? key : `${key} ${values.count}`,
}));
// The forms have tests of their own.
for (const form of [
  "ai-config-form",
  "decision-model-form",
  "image-generation-form",
  "prompts-form",
  "recipe-details-form",
  "recipe-imports-form",
  "transcription-form",
]) {
  vi.doMock(`@/features/admin/components/ai/${form}`, () => ({ default: () => <p>{form}</p> }));
}
vi.doMock("@/features/admin/components/catalogue/ingredient-catalogue-form", () => ({
  default: () => null,
}));

const { default: AIProcessingCard } =
  await import("@/features/admin/components/ai/ai-processing-card");

const AI = { enabled: true, provider: "openai", model: "gpt-5-mini", apiKey: "••••" };

const row = (title: string) =>
  screen.getByRole("button", { name: new RegExp(`^${title}\\.title`) });

beforeEach(() => {
  window.history.replaceState(null, "", "/settings/admin");
  Element.prototype.scrollIntoView = vi.fn();
});

describe("AIProcessingCard", () => {
  it("lists the sections in the canvas's order, each with its value", () => {
    setConfigs({
      ai_config: AI,
      transcription_config: { provider: "openai", model: "whisper-1" },
      video_config: { enabled: true },
      prompts: { changedCount: 2 },
    });
    render(<AIProcessingCard />);

    const titles = screen
      .getAllByRole("button")
      .map((button) => /(\w+)\.title/.exec(button.textContent ?? "")?.[1]);

    expect(titles).toEqual([
      "aiConfig",
      "transcription",
      "imageGeneration",
      "decisionModel",
      "recipeImports",
      "recipeDetails",
      "ingredientCatalogue",
      "prompts",
    ]);
    expect(row("aiConfig")).toHaveTextContent("providers.openai · gpt-5-mini");
    expect(row("recipeImports")).toHaveTextContent("values.videosOn");
    expect(row("prompts")).toHaveTextContent("values.changed 2");
    expect(screen.getByText("A key was refused")).toBeInTheDocument();
  });

  it("says what a row needs, and its button opens that section", async () => {
    setConfigs({ ai_config: AI, transcription_config: { provider: "disabled" } });
    render(<AIProcessingCard />);

    expect(row("recipeImports")).toHaveTextContent("needs.transcription");
    fireEvent.click(row("recipeImports"));
    fireEvent.click(screen.getByRole("button", { name: "notes.setUpTranscription" }));

    await waitFor(() => expect(row("transcription")).toHaveFocus());
    expect(row("transcription")).toHaveAttribute("aria-expanded", "true");
    expect(window.location.hash).toBe("#transcription");
  });

  it("asks for the AI provider while AI is off, and still says whether barcodes are on", () => {
    setConfigs({ ai_config: { enabled: false } });
    render(<AIProcessingCard />);

    expect(row("aiConfig")).toHaveTextContent("values.notSetUp");
    for (const title of ["imageGeneration", "recipeImports", "recipeDetails"]) {
      expect(row(title)).toHaveTextContent("needs.aiProvider");
    }
    expect(within(row("ingredientCatalogue")).getByText("values.barcodesOn")).toBeInTheDocument();
  });

  it("opens the section the link names, and drops the link when it closes", async () => {
    window.history.replaceState(null, "", "/settings/admin#prompts");
    setConfigs({ ai_config: AI });
    render(<AIProcessingCard />);

    await waitFor(() => expect(row("prompts")).toHaveAttribute("aria-expanded", "true"));
    fireEvent.click(row("prompts"));
    expect(window.location.hash).toBe("");
  });

  it("names both of what keeps Recipe imports from saving videos", () => {
    setConfigs({
      ai_config: { ...AI, apiKey: undefined },
      transcription_config: { provider: "disabled" },
    });
    render(<AIProcessingCard />);
    fireEvent.click(row("recipeImports"));

    for (const action of ["notes.setUpAI", "notes.setUpTranscription"]) {
      expect(screen.getByRole("button", { name: action })).toBeInTheDocument();
    }
  });

  it("groups the sections as connections, what AI does and advanced", () => {
    setConfigs({ ai_config: AI });
    render(<AIProcessingCard />);

    // Each row's trigger sits in a heading of its own, so only the groups' are read.
    const groups = screen.getAllByRole("heading", { name: /^groups\./ }).map((heading) => ({
      heading: heading.textContent,
      rows: within(heading.closest("section")!)
        .getAllByRole("button")
        .map((button) => /(\w+)\.title/.exec(button.textContent ?? "")?.[1]),
    }));

    expect(groups).toEqual([
      {
        heading: "groups.connections",
        rows: ["aiConfig", "transcription", "imageGeneration", "decisionModel"],
      },
      {
        heading: "groups.whatAIDoes",
        rows: ["recipeImports", "recipeDetails", "ingredientCatalogue"],
      },
      { heading: "groups.advanced", rows: ["prompts"] },
    ]);
  });

  it("says what an incomplete connection needs instead of naming it", () => {
    setConfigs({
      ai_config: AI,
      transcription_config: { provider: "generic-openai", model: "whisper" },
      image_generation_config: { provider: "openai" },
    });
    render(<AIProcessingCard />);

    expect(row("transcription")).toHaveTextContent("needs.endpoint");
    expect(row("imageGeneration")).toHaveTextContent("needs.model");
  });

  it("treats AI on without its key as unable to work, for every row that depends on it", () => {
    setConfigs({
      ai_config: { enabled: true, provider: "openai", model: "gpt-5-mini" },
      transcription_config: { provider: "openai", model: "whisper-1", apiKey: "••••" },
      video_config: { enabled: true },
    });
    render(<AIProcessingCard />);

    expect(row("aiConfig")).toHaveTextContent("needs.apiKey");
    for (const title of ["recipeImports", "recipeDetails", "ingredientCatalogue"]) {
      expect(row(title)).toHaveTextContent("needs.aiProvider");
    }
  });

  it("counts an endpoint borrowed from the AI provider", () => {
    setConfigs({
      ai_config: { enabled: true, provider: "ollama", model: "llama", endpoint: "http://a:1" },
      transcription_config: { provider: "ollama", model: "whisper" },
      video_config: { enabled: true },
    });
    render(<AIProcessingCard />);

    expect(row("recipeImports")).toHaveTextContent("values.videosOn");
  });

  it("opens the section of a link followed while the page is open", async () => {
    setConfigs({ ai_config: AI });
    render(<AIProcessingCard />);
    fireEvent.click(row("decisionModel"));

    act(() => {
      window.history.replaceState(null, "", "/settings/admin#prompts");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });

    await waitFor(() => expect(row("prompts")).toHaveAttribute("aria-expanded", "true"));
    expect(row("decisionModel")).toHaveAttribute("aria-expanded", "true");
  });
});
