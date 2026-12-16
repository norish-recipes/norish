/** Add to pantry: the text, the tiles and the entry step all lead to the "to add" list, which only
 * Add saves. */
import type { ReactNode } from "react";
import { AddToPantryPanel } from "@/features/groceries/components/pantry/add-to-pantry-panel";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryAddStart } from "@norish/shared-react/groceries";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { pantryEntry, renderInEnglish } from "../../../__tests__/helpers/pantry-text";

const addPantryIngredient = vi.fn();
const onion = { id: "i-onion", name: "onion", localeNames: {}, icon: null };
const garlic = { ingredientId: "i-garlic", name: "garlic" };

vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => null,
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-15",
}));
vi.mock("../../../../../packages/shared-react/src/trpc", () => ({ useTRPCClient: () => ({}) }));
vi.mock("../../../../../packages/shared-react/src/offline/optimistic-updates", () => ({
  markHousehold: () => ({}),
  mayRestore: () => true,
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQueryClient: () => ({}),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hooks come by path
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-add-screen")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/pantry-offers")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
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
  FromYourRecipes: ({
    isAdded,
    onOpen,
    onToggle,
  }: {
    isAdded: (food: typeof garlic) => boolean;
    onOpen: (food: typeof garlic) => void;
    onToggle: (food: typeof garlic) => void;
  }) => (
    <div data-testid="from-your-recipes">
      <button type="button" onClick={() => onOpen(garlic)}>
        open garlic
      </button>
      <button type="button" onClick={() => onToggle(garlic)}>
        {isAdded(garlic) ? "uncheck garlic" : "plus garlic"}
      </button>
    </div>
  ),
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatUnitOnly: (unit: string) => unit,
    formatAmountUnit: (amount: number | null) => (amount === null ? "" : `${amount}×`),
  }),
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({
    title,
    titleStart,
    children,
  }: {
    title: string;
    titleStart?: ReactNode;
    children: ReactNode;
  }) => (
    <div role="dialog" aria-label={title}>
      {titleStart}
      {children}
    </div>
  );

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});

const onClose = vi.fn();
const show = () =>
  renderInEnglish(<AddToPantryPanel open items={[pantryEntry()]} onClose={onClose} />);
const name = () => screen.getByTestId("pantry-name");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const press = (label: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name: label }));
const add = () => screen.getByTestId("add-pantry-ingredient");
const plain = { amount: null, unit: null, expiryDate: null };

beforeEach(() => vi.clearAllMocks());

describe("AddToPantryPanel", () => {
  it("opens on the field, with foods from your recipes and Add greyed", () => {
    show();

    expect(name()).toHaveFocus();
    expect(screen.getByTestId("from-your-recipes")).toBeInTheDocument();
    expect(screen.queryByLabelText("Amount")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("puts a tile's food on the list with +, and adds it only on Add", () => {
    show();
    press("plus garlic");

    expect(screen.getByText("To add")).toBeInTheDocument();
    expect(addPantryIngredient).not.toHaveBeenCalled();
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledWith(garlic, "garlic", plain, {
      splitCommas: true,
      locale: "en",
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("takes a food off again with its check, or with its row's button", () => {
    show();
    press("plus garlic");
    press("uncheck garlic");
    expect(add()).toBeDisabled();

    press("plus garlic");
    press("Don't add garlic");
    expect(screen.queryByText("To add")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("opens a tile's amount step, whose Done puts the food on the list", () => {
    show();
    press("open garlic");

    expect(screen.getByRole("dialog", { name: "garlic" })).toBeInTheDocument();
    type(screen.getByLabelText("Amount"), "3");
    press("Done");

    expect(screen.getByRole("button", { name: "Edit garlic, 3×" })).toBeInTheDocument();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  it("leaves the list as it was on Back", () => {
    show();
    press("open garlic");
    type(screen.getByLabelText("Amount"), "3");
    press("Back");

    expect(screen.queryByText("To add")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("corrects a row through the same step", () => {
    show();
    press("plus garlic");
    press("Edit garlic");
    type(screen.getByLabelText("Amount"), "2");
    press("Done");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(addPantryIngredient).toHaveBeenCalledWith(
      garlic,
      "garlic",
      { ...plain, amount: 2 },
      expect.anything()
    );
  });

  it("stays open with an empty field while Add another is on", () => {
    show();
    fireEvent.click(screen.getByRole("switch", { name: "Add another" }));
    type(name(), "leek");
    fireEvent.click(add());

    expect(addPantryIngredient).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(name()).toHaveValue("");
  });

  it("fills the amount from the text, until it is set by hand", () => {
    show();
    type(name(), "2 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("2");

    type(screen.getByLabelText("Amount"), "5");
    type(name(), "3 onions");
    expect(screen.getByLabelText("Amount")).toHaveValue("5");
  });

  it("adds the list and what is typed on Enter, and closes", () => {
    show();
    press("plus garlic");
    type(name(), "2 onions");
    fireEvent.keyDown(name(), { key: "Enter" });

    expect(addPantryIngredient).toHaveBeenCalledTimes(2);
    expect(addPantryIngredient).toHaveBeenLastCalledWith(
      "onions",
      "onions",
      { amount: 2, unit: null, expiryDate: null },
      { splitCommas: true, locale: "en", catalogue: [onion] }
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("puts a catalogue tile's food on the list with the typed amount, and empties the field", () => {
    show();
    type(name(), "2 onions");
    press("Add onion to your pantry");

    expect(name()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Edit onion, 2×" })).toBeInTheDocument();
  });

  it("refuses an amount the pantry can't hold", () => {
    show();
    type(name(), "onion");
    type(screen.getByLabelText("Amount"), "lots");

    expect(add()).toBeDisabled();
    fireEvent.keyDown(name(), { key: "Enter" });
    expect(addPantryIngredient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers a kept food of the typed name like any other", () => {
    show();
    type(name(), "eggs");

    expect(screen.queryByText("Already in your pantry")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
    press("Add eggs with an amount or date");
    type(screen.getByLabelText("Amount"), "6");
    press("Done");

    expect(screen.getByRole("button", { name: "Edit eggs, 6×" })).toBeInTheDocument();
    expect(add()).toBeEnabled();
  });

  it("starts each opening fresh, even one made before the last finished closing", () => {
    const onions = { ingredientId: "i-onions", name: "onions" };
    const panel = (open: boolean, start: PantryAddStart | null) => (
      <AddToPantryPanel items={[pantryEntry()]} open={open} start={start} onClose={onClose} />
    );
    const { rerender } = renderInEnglish(panel(true, null));

    press("plus garlic");
    rerender(panel(false, null));
    rerender(panel(true, { food: onions, step: true, household: null }));
    expect(screen.getByRole("dialog", { name: "onions" })).toBeInTheDocument();
    press("Done");

    expect(screen.getAllByRole("button", { name: /^Edit / }).map((row) => row.textContent)).toEqual(
      [expect.stringContaining("onions")]
    );
    expect(name()).toHaveFocus();
  });
});
