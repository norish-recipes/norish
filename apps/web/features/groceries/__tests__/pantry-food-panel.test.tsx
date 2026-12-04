/** The Pantry food panel's content outlives the slide-away, so each opening must start clean. */
import type { ReactNode } from "react";
import { useState } from "react";
import { PantryFoodPanel } from "@/features/groceries/components/pantry/pantry-food-panel";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryIngredientDto } from "@norish/shared/contracts";

const food = { id: "p-salt", ingredientId: "i-salt", name: "Salt" } as PantryIngredientDto;

// The real Panel keeps its children mounted until the exit animation ends; this one always does.
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel };
});
vi.mock("@/components/shared/action-button", () => ({
  ActionButton: ({ children, onPress, ...rest }: { children: ReactNode; onPress: () => void }) => (
    <button type="button" onClick={onPress} {...rest}>
      {children}
    </button>
  ),
  ActionButtonGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
vi.mock("@norish/shared-react/groceries", () => ({
  usePantryFoodDraft: () => {
    const [keep, setKeep] = useState(true);

    return { keep, inGroceries: false, groceriesKnown: true, dirty: !keep, setKeep, save: vi.fn() };
  },
}));

describe("PantryFoodPanel", () => {
  it("drops a discarded draft when the same food is opened again mid-animation", () => {
    const { rerender } = render(<PantryFoodPanel item={food} open onClose={vi.fn()} />);

    fireEvent.click(screen.getByText("remove", { selector: "[data-testid=pantry-food-keep] *" }));
    expect(screen.getByTestId("pantry-food-keep")).toHaveTextContent("notInYourPantry");

    rerender(<PantryFoodPanel item={null} open={false} onClose={vi.fn()} />);
    rerender(<PantryFoodPanel item={food} open onClose={vi.fn()} />);
    expect(screen.getByTestId("pantry-food-keep")).toHaveTextContent("inYourPantry");
    expect(screen.getByTestId("pantry-food-keep")).not.toHaveTextContent("notInYourPantry");
  });
});
