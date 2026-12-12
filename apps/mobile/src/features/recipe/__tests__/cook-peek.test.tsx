// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";

vi.mock("react-native", () => ({
  View: ({ children, style }: { children?: ReactNode; style?: { pointerEvents?: string } }) => (
    <div data-pointer-events={style?.pointerEvents}>{children}</div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
const layout = vi.hoisted(() => ({ unfolded: false }));

vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() =>
    layout.unfolded ? [951, 669, 84] : [466, 678, 84]
  )
);
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@norish/shared-react/recipes", () => ({
  useLoadedPageRecipe: () => ({ systemUsed: "metric" }),
  usePageIngredients: () => [],
}));
vi.mock("../components/step-ingredients-line", () => ({
  StepIngredientsLine: () => <button data-testid="step-ingredients-toggle" type="button" />,
}));
vi.mock("../components/steps-section", () => ({ StepPhotos: () => null, StepText: () => null }));

const { PeekBody, StepBody } = await import("../components/cook-step-body");

describe("PeekBody", () => {
  it("draws the Step Ingredients line where no press reaches it", () => {
    const step = { text: "Stir", stepIngredients: [] } as unknown as ResolvedCookingModeStep;
    render(<PeekBody step={step} />);

    expect(
      screen.getByTestId("step-ingredients-toggle").closest("[data-pointer-events=none]")
    ).not.toBeNull();
  });
});

describe("StepBody", () => {
  const step = {
    text: "Stir",
    stepNumber: 1,
    images: [],
    stepIngredients: [],
  } as unknown as ResolvedCookingModeStep;

  it("keeps the Step Ingredients line closed, and leaves it to the split's list unfolded", () => {
    layout.unfolded = false;
    const { unmount } = render(<StepBody step={step} />);

    expect(screen.queryByTestId("step-ingredients-toggle")).not.toBeNull();
    unmount();

    layout.unfolded = true;
    render(<StepBody step={step} />);
    expect(screen.queryByTestId("step-ingredients-toggle")).toBeNull();
    layout.unfolded = false;
  });
});
