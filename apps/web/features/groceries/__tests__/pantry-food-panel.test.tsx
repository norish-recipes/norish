/**
 * The Pantry food panel: nothing changes until Save, the words say an entry's state, and the
 * content outlives the slide-away, so each opening must start clean.
 */
import type { ReactNode } from "react";
import { PantryFoodPanel } from "@/features/groceries/components/pantry/pantry-food-panel";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { PantryIngredientDto } from "@norish/shared/contracts";

const mutations = {
  savePantryFood: vi.fn(() => true),
};

function entry(id: string, over: Partial<PantryIngredientDto> = {}): PantryIngredientDto {
  return {
    id,
    userId: "u1",
    ingredientId: "i-salt",
    name: "salt",
    amount: null,
    unit: null,
    expiryDate: null,
    runOut: false,
    version: 1,
    ancestorIds: [],
    localeNames: {},
    ...over,
  };
}

const food = (...entries: PantryIngredientDto[]) => ({ key: "i-salt", entries });

vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => mutations,
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-groceries-query", () => ({
  useLinesOnTheList: () => [],
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-grocery-edit", () => ({
  useDeleteGrocery: () => vi.fn(),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-put-on-the-list", () => ({
  usePutOnTheList: () => ({ put: vi.fn() }),
}));
vi.mock("../../../../../packages/shared-react/src/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-food-view")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
  // @boundaries-ignore as above
  ...(await import("../../../../../packages/shared-react/src/groceries/use-stock-text")),
}));
vi.mock("../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-14",
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter(Boolean).join(" "),
    formatUnitOnly: (unit: string) => unit,
  }),
}));
// The real Panel keeps its children mounted until the exit animation ends; this one always does.
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { entry?: string }) =>
    values?.entry ? `${key} ${values.entry}` : key,
  useLocale: () => "en",
}));

/** Presses the one button starting with the words; an entry's goes on with its amount and date. */
const press = (words: string) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${words}`) }));
const save = () => screen.getByTestId("pantry-food-save");

describe("PantryFoodPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("drops a discarded draft when the same food is opened again mid-animation", () => {
    const salt = food(entry("p-salt"));
    const { rerender } = render(<PantryFoodPanel food={salt} open onClose={vi.fn()} />);

    fireEvent.click(screen.getByText("remove", { selector: "[data-testid=pantry-food-keep] *" }));
    expect(screen.getByTestId("pantry-food-keep")).toHaveTextContent("notInYourPantry");

    rerender(<PantryFoodPanel food={null} open={false} onClose={vi.fn()} />);
    rerender(<PantryFoodPanel food={salt} open onClose={vi.fn()} />);
    expect(screen.getByTestId("pantry-food-keep")).toHaveTextContent("inYourPantry");
    expect(screen.getByTestId("pantry-food-keep")).not.toHaveTextContent("notInYourPantry");
  });

  it("marks an entry used or thrown away in place, with Undo, until Save", () => {
    const onClose = vi.fn();
    const both = food(
      entry("p-old", { amount: 2, expiryDate: "2026-12-11" }),
      entry("p-new", { amount: 4 })
    );

    render(<PantryFoodPanel food={both} open onClose={onClose} />);
    expect(save()).toBeDisabled();
    press("thrownAway");
    expect(screen.getByRole("button", { name: /^undo/ })).toBeInTheDocument();
    expect(screen.queryByText("savingRunsOut")).not.toBeInTheDocument();
    press("used");
    expect(screen.getByText("savingRunsOut")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /^undo/ })[1]!);
    expect(mutations.savePantryFood).not.toHaveBeenCalled();
    fireEvent.click(save());

    expect(mutations.savePantryFood.mock.calls).toEqual([
      [{ id: "p-old", entries: [{ id: "p-old", version: 1, used: true }] }],
    ]);
    expect(onClose).toHaveBeenCalled();
  });

  it("tells two entries of one amount apart by their dates in each button's name", () => {
    const both = food(
      entry("p-a", { amount: 1, expiryDate: "2026-12-14" }),
      entry("p-b", { amount: 1, expiryDate: "2026-12-15" })
    );

    render(<PantryFoodPanel food={both} open onClose={vi.fn()} />);
    press("used, 1, expiresToday");
    expect(screen.getByRole("button", { name: "undo, 1, expiresToday" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "used, 1, expiresTomorrow" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "editEntry 1, expiresTomorrow" })).toBeVisible();
  });

  it("opened by Restock, saves the restock beside a housemate's and closes", () => {
    const onClose = vi.fn();
    const out = food(entry("p-salt", { amount: 500, runOut: true }));
    const { rerender } = render(<PantryFoodPanel food={out} open restock onClose={onClose} />);

    rerender(
      <PantryFoodPanel
        food={food(entry("p-salt", { amount: 2, version: 2 }))}
        open
        restock
        onClose={onClose}
      />
    );
    fireEvent.click(save());

    expect(mutations.savePantryFood).toHaveBeenCalledWith({
      id: "p-salt",
      entries: [],
      restock: {
        id: expect.any(String),
        ingredientId: "i-salt",
        amount: 500,
        unit: null,
        expiryDate: null,
      },
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("holds an entry's edit until Save", () => {
    render(<PantryFoodPanel food={food(entry("p-salt", { amount: 2 }))} open onClose={vi.fn()} />);
    press("editEntry");
    fireEvent.change(screen.getByRole("textbox", { name: "amount" }), { target: { value: "5" } });
    press("done");
    expect(screen.getByTestId("pantry-entry")).toHaveTextContent("5");
    expect(mutations.savePantryFood).not.toHaveBeenCalled();
    fireEvent.click(save());

    expect(mutations.savePantryFood.mock.calls).toEqual([
      [{ id: "p-salt", entries: [{ id: "p-salt", version: 1, edit: { amount: 5 } }] }],
    ]);
  });

  it("opened by Restock, saves with the amount it last had, changeable, greyed only for one it can't hold", () => {
    const onClose = vi.fn();
    const out = food(entry("p-salt", { amount: 500, unit: "ml", runOut: true }));

    render(<PantryFoodPanel food={out} open restock onClose={onClose} />);
    const amount = screen.getByRole("textbox", { name: "amount" });

    expect(amount).toHaveValue("500");
    fireEvent.change(amount, { target: { value: "lots" } });
    expect(save()).toBeDisabled();
    fireEvent.change(amount, { target: { value: "" } });
    fireEvent.click(save());

    expect(mutations.savePantryFood.mock.calls).toEqual([
      [
        {
          id: "p-salt",
          entries: [],
          restock: {
            id: expect.any(String),
            ingredientId: "i-salt",
            amount: null,
            unit: "ml",
            expiryDate: null,
          },
        },
      ],
    ]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("goes back from Restock to the food, whose own Restock is Done and then Save", () => {
    const onClose = vi.fn();

    render(
      <PantryFoodPanel
        food={food(entry("p-salt", { amount: 500, runOut: true }))}
        open
        restock
        onClose={onClose}
      />
    );
    press("cancel");
    expect(screen.getByText("runOut")).toBeInTheDocument();

    press("restock");
    press("done");
    expect(mutations.savePantryFood).not.toHaveBeenCalled();
    expect(screen.getByTestId("pantry-entry")).toHaveTextContent("500");
    fireEvent.click(save());
    expect(mutations.savePantryFood).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("takes a restock back with Undo", () => {
    render(
      <PantryFoodPanel food={food(entry("p-salt", { runOut: true }))} open onClose={vi.fn()} />
    );
    press("restock");
    press("done");
    press("undo");

    expect(screen.getByText("runOut")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("offers everything on a food added offline, not synced yet", () => {
    const added = food(entry("p-new", { userId: "", ingredientId: "", amount: 3 }));

    render(<PantryFoodPanel food={added} open onClose={vi.fn()} />);
    press("used");
    fireEvent.click(save());

    expect(mutations.savePantryFood).toHaveBeenCalledWith({
      id: "p-new",
      entries: [{ id: "p-new", version: 1, used: true }],
    });
  });
});
