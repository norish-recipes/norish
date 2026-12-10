import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { SmartInstruction } from "@/features/recipes/components/read-only/smart-instruction";

// The page's rights decide recipe links; these tests are about the text around them.
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useRecipeLinksOpen: () => true,
}));
vi.mock("@norish/shared/lib/logger", () => ({
  createClientLogger: () => () => ({ warn: () => {} }),
}));

const timers = vi.hoisted(() => ({ enabled: false }));

vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: timers.enabled }),
  useTimerKeywordsQuery: () => ({
    timerKeywords: { enabled: true, hours: ["hours"], minutes: ["minutes"], seconds: [] },
  }),
}));

// A chip shows the time it starts.
vi.mock("@/components/timer-chip", () => ({
  TimerChip: ({ originalText }: { originalText: string }) => (
    <span data-testid="timer-chip">{originalText}</span>
  ),
}));

describe("SmartInstruction", () => {
  it("does not render timers when timers are disabled", () => {
    render(
      <SmartInstruction recipeId="r1" recipeName="R" stepIndex={0} text={"Bake for 10 minutes"} />
    );

    expect(screen.queryByTestId("timer-chip")).toBeNull();
    expect(screen.getByText(/Bake for 10 minutes/)).toBeInTheDocument();
  });

  describe("with timers on", () => {
    beforeEach(() => {
      timers.enabled = true;
    });
    afterEach(() => {
      timers.enabled = false;
    });

    it("keeps a bold number before a range's dash as bold text, the time after it one chip", () => {
      const { container } = render(
        <SmartInstruction
          recipeId="r1"
          recipeName="R"
          stepIndex={0}
          text="Simmer **10**–15 minutes"
        />
      );

      expect(screen.getAllByTestId("timer-chip").map((chip) => chip.textContent)).toEqual([
        "15 minutes",
      ]);
      expect(container.querySelector("strong")).toHaveTextContent("10");
      expect(container).not.toHaveTextContent("*");
    });

    it("draws a time whose number alone is bold as one chip, no marker left", () => {
      const { container } = render(
        <SmartInstruction recipeId="r1" recipeName="R" stepIndex={0} text="Bake **20** minutes" />
      );

      expect(screen.getAllByTestId("timer-chip").map((chip) => chip.textContent)).toEqual([
        "20 minutes",
      ]);
      expect(container.querySelector("strong")).toBeNull();
      expect(container).not.toHaveTextContent("*");
    });

    it("keeps a recipe link whole beside the time after it", () => {
      const id = "0b9c7d1e-1f2a-4b3c-9d8e-7f6a5b4c3d21";

      render(
        <SmartInstruction
          recipeId="r1"
          recipeName="R"
          stepIndex={0}
          text={`Stir in [Pesto](id:${id}) 10 minutes`}
        />
      );

      expect(screen.getByRole("link", { name: "Pesto" })).toHaveAttribute("href", `/recipes/${id}`);
      expect(screen.getAllByTestId("timer-chip").map((chip) => chip.textContent)).toEqual([
        "10 minutes",
      ]);
    });
  });
});
