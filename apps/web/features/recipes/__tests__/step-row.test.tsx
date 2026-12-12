import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { ReadonlyStepsList } from "@/features/recipes/components/read-only/readonly-steps-list";

vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useRecipeLinksOpen: () => true,
}));
vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: true }),
  useTimerKeywordsQuery: () => ({
    timerKeywords: { enabled: true, hours: ["hours"], minutes: ["minutes"], seconds: [] },
  }),
}));
vi.mock("@/components/timer-chip", () => ({
  TimerChip: ({ originalText }: { originalText: string }) => (
    <button type="button">{originalText}</button>
  ),
}));
vi.mock("@/features/recipes/components/media/image-lightbox", () => ({
  default: () => null,
}));

function renderSteps(...texts: string[]) {
  return render(
    <ReadonlyStepsList
      enableTimers
      interactive
      steps={texts.map((step, order) => ({ step, order, systemUsed: "metric" }))}
      systemUsed="metric"
    />
  );
}

const rows = () => screen.getAllByRole("button", { pressed: false });

describe("a step row", () => {
  it("starts with its number inside the sentence, with no total", () => {
    renderSteps("Boil the water.", "Add the salt.");

    expect(rows().map((row) => row.textContent)).toEqual([
      "1. Boil the water.",
      "2. Add the salt.",
    ]);
  });

  it("numbers the step after a heading from one, and gives the heading none", () => {
    renderSteps("# Sauce", "Whisk it.");

    expect(screen.getByRole("heading", { name: "Sauce" })).toBeInTheDocument();
    expect(rows().map((row) => row.textContent)).toEqual(["1. Whisk it."]);
  });

  it("leads a step that starts with a link", () => {
    renderSteps("[The dashi](https://example.com/dashi) goes in first.");

    expect(rows()[0]).toHaveTextContent("1. The dashi goes in first.");
    expect(screen.getByRole("link", { name: "The dashi" })).toBeInTheDocument();
  });

  it("leads a step that starts with a timer", () => {
    renderSteps("10 minutes on a low heat.");

    expect(rows()[0]).toHaveTextContent("1. 10 minutes on a low heat.");
    expect(screen.getByRole("button", { name: "10 minutes" })).toBeInTheDocument();
  });

  it("is marked done by a tap and keeps its number", () => {
    renderSteps("Whisk it.");

    fireEvent.click(rows()[0]!);

    const row = screen.getByRole("button", { pressed: true });

    expect(row).toHaveTextContent("1. Whisk it.");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
