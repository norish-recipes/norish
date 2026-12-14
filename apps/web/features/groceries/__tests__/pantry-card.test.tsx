import { PantryCard } from "@/features/groceries/components/pantry/pantry-card";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryIngredientDto } from "@norish/shared/contracts";

import { pantryEntry, renderInEnglish } from "../../../__tests__/helpers/pantry-text";

vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-14",
}));
vi.mock("@/components/ingredients/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter(Boolean).join(" "),
  }),
}));

const onPut = vi.fn();
const onOpen = vi.fn();
const onRestock = vi.fn();
const show = (entries: PantryIngredientDto[], onList = false) =>
  renderInEnglish(
    <PantryCard
      food={{ key: "i-egg", entries }}
      onList={onList}
      onOpen={onOpen}
      onPut={onPut}
      onRestock={onRestock}
    />
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => vi.clearAllMocks());

describe("PantryCard", () => {
  it("says the soonest entry and how many more", () => {
    show([
      pantryEntry({ amount: 2, expiryDate: "2026-12-15" }),
      pantryEntry({ id: "p-later", amount: 6, expiryDate: "2027-01-02" }),
    ]);

    expect(screen.getByText("2 · +1 more")).toBeInTheDocument();
    expect(screen.getByText("Expires tomorrow")).toBeInTheDocument();
    press("eggs, 2, +1 more, Expires tomorrow");
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("gives Expired the weight of Expires", () => {
    show([pantryEntry({ expiryDate: "2026-12-10" })]);

    expect(screen.getByText("Expired Dec 10")).toHaveClass("font-semibold");
  });

  it("says nothing of an amount or date it does not have", () => {
    show([pantryEntry()]);

    expect(screen.getByRole("listitem")).toHaveTextContent(/^eggs$/);
  });

  it("opens, and puts the food on the list, each from its own button", () => {
    show([pantryEntry()]);

    press("eggs");
    expect(onOpen).toHaveBeenCalledOnce();
    press("Add to groceries, eggs");
    expect(onPut).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("says the food is in groceries in place of the cart", () => {
    show([pantryEntry()], true);

    expect(screen.getByText("In groceries")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add to groceries/ })).not.toBeInTheDocument();
  });

  it("offers Restock on a run-out food, whose date no longer counts", () => {
    show([pantryEntry({ runOut: true, amount: 2, expiryDate: "2026-12-15" })]);

    expect(screen.getByText("Run out")).toBeInTheDocument();
    expect(screen.queryByText("Expires tomorrow")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "eggs, had 2, Run out" })).toBeInTheDocument();
    press("Restock, eggs");
    expect(onRestock).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();
  });
});
