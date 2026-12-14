/** Add to pantry: the fields follow the text until set by hand, and go along with the food. */
import type { ReactNode } from "react";
import { AddToPantryPanel } from "@/features/groceries/components/pantry/add-to-pantry-panel";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { pantryEntry, renderInEnglish } from "../../../__tests__/helpers/pantry-text";

const addPantryIngredient = vi.fn();
const onion = { id: "i-onion", name: "onion", localeNames: {}, icon: null };

vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-field")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-stock-text")),
}));
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useSpellingRules: () => BASE_SPELLING_RULES,
}));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: vi.fn(),
  usePantryCatalogue: (typed: string) => ({ matches: typed.startsWith("onion") ? [onion] : [] }),
}));
vi.mock("@/components/ingredients/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/features/groceries/components/pantry/from-your-recipes", () => ({
  FromYourRecipes: () => <div data-testid="from-your-recipes" />,
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});

const onClose = vi.fn();
const show = () =>
  renderInEnglish(<AddToPantryPanel open items={[pantryEntry()]} onClose={onClose} />);
const name = () => screen.getByTestId("pantry-name");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe("AddToPantryPanel", () => {
  it("opens on the field, with foods from your recipes until something is typed", () => {
    show();

    expect(name()).toHaveFocus();
    expect(screen.getByTestId("from-your-recipes")).toBeInTheDocument();
    expect(screen.queryByLabelText("Amount")).not.toBeInTheDocument();
  });

  it("fills the amount from the text, until it is set by hand", () => {
    show();
    type(name(), "2 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("2");

    type(screen.getByLabelText("Amount"), "5");
    type(name(), "3 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("5");
  });

  it("adds what is typed on Enter with its stock, and closes", () => {
    show();
    type(name(), "2 onions");
    fireEvent.keyDown(name(), { key: "Enter" });

    expect(addPantryIngredient).toHaveBeenCalledWith(
      "onions",
      "onions",
      { amount: 2, unit: null, expiryDate: null },
      { splitCommas: true, locale: "en", catalogue: [onion] }
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("adds a picked food by its Ingredient, with the same stock", () => {
    show();
    type(name(), "2 onions");
    fireEvent.click(screen.getByRole("button", { name: "Add onion to your pantry" }));

    expect(addPantryIngredient).toHaveBeenCalledWith(
      { ingredientId: "i-onion", name: "onion", localeNames: {} },
      "onion",
      { amount: 2, unit: null, expiryDate: null },
      expect.anything()
    );
  });

  it("refuses an amount the pantry can't hold", () => {
    show();
    type(name(), "onion");
    type(screen.getByLabelText("Amount"), "lots");

    expect(screen.getByTestId("add-pantry-ingredient")).toBeDisabled();
    fireEvent.keyDown(name(), { key: "Enter" });
    expect(addPantryIngredient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says a food is already kept, and adds it again only with a stock of its own", () => {
    show();
    type(name(), "eggs");
    expect(screen.getByText("Already in your pantry")).toBeInTheDocument();
    expect(screen.getByTestId("add-pantry-ingredient")).toBeDisabled();

    type(screen.getByLabelText("Amount"), "6");
    expect(screen.getByTestId("add-pantry-ingredient")).toBeEnabled();
  });
});
