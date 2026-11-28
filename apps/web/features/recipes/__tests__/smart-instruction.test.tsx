import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

vi.mock("@norish/shared-react/config", () => ({
  useTimersEnabledQuery: () => ({ timersEnabled: false }),
  useTimerKeywordsQuery: () => ({
    timerKeywords: { enabled: true, hours: [], minutes: [], seconds: [] },
  }),
}));

// Replace the TimerChip with a simple marker to detect it if rendered
vi.mock("@/components/timer-chip", () => ({
  TimerChip: ({ _children }: any) => <span>TIMER_CHIP</span>,
}));

describe("SmartInstruction", () => {
  it("does not render timers when timers are disabled", () => {
    render(
      <SmartInstruction recipeId="r1" recipeName="R" stepIndex={0} text={"Bake for 10 minutes"} />
    );

    expect(screen.queryByText("TIMER_CHIP")).toBeNull();
    expect(screen.getByText(/Bake for 10 minutes/)).toBeInTheDocument();
  });
});
