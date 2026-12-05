import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import IngredientInput from "@/features/recipes/components/editor/ingredient-input";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";

const unitsQuery = vi.hoisted(() => ({ now: { units: {} as UnitsMap, isLoading: false } }));

vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => unitsQuery.now,
}));

// The foods the typed names already name, as the catalogue would answer.
const foods = vi.hoisted(() => new Map<string, string | null>());

vi.mock("@/components/ingredients/ingredient-icon", () => ({
  IngredientIcon: ({ ingredientId }: { ingredientId: string | null }) => (
    <span data-food={ingredientId ?? ""} data-testid="row-icon" />
  ),
}));
vi.mock("@norish/shared-react/ingredients", () => ({
  useFoodsByName: () => foods,
  useIngredientIcons: () => {},
}));

vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useRecipeAutocomplete: () => ({ suggestions: [], isLoading: false }),
}));

// The reader's Device Preferences: amounts in `amountDisplay`, units written out.
const preferences = vi.hoisted(() => ({ amountDisplay: "decimal" }));

vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: (key: string) => [
    key === "amountDisplay" ? preferences.amountDisplay : "written",
    () => undefined,
  ],
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

const reorderGroup = vi.hoisted(() => ({
  values: [] as unknown[],
  onReorder: null as ((next: unknown[]) => void) | null,
}));

// Drag-and-drop is irrelevant here, and the real library needs layout
// measurements jsdom cannot provide.
vi.mock("motion/react", () => ({
  Reorder: {
    Group: ({
      children,
      values,
      onReorder,
    }: {
      children?: React.ReactNode;
      values: unknown[];
      onReorder: (next: unknown[]) => void;
    }) => {
      reorderGroup.values = values;
      reorderGroup.onReorder = onReorder;

      return <ul>{children}</ul>;
    },
    Item: ({ children }: { children?: React.ReactNode }) => <li>{children}</li>,
  },
  useDragControls: () => ({ start: () => undefined }),
}));

describe("IngredientInput", () => {
  afterEach(() => {
    unitsQuery.now = { units: {}, isLoading: false };
    preferences.amountDisplay = "decimal";
    reorderGroup.values = [];
    reorderGroup.onReorder = null;
  });

  it("parses a row typed before the units loaded again once they have", () => {
    unitsQuery.now = { units: {}, isLoading: true };
    const onChange = vi.fn();
    const { rerender } = render(<IngredientInput ingredients={[]} onChange={onChange} />);

    fireEvent.change(screen.getByPlaceholderText("placeholder"), {
      target: { value: "2 Tassen Mehl" },
    });
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);

    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({
      amount: 2,
      unit: "cup",
      ingredientName: "Mehl",
    });

    const calls = onChange.mock.calls.length;

    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("parses a row typed while the units query is paused once they arrive", () => {
    // A paused or errored first fetch is not loading, yet its map is still empty.
    unitsQuery.now = { units: {}, isLoading: false };
    const onChange = vi.fn();
    const { rerender } = render(<IngredientInput ingredients={[]} onChange={onChange} />);

    fireEvent.change(screen.getByPlaceholderText("placeholder"), {
      target: { value: "2 Tassen Mehl" },
    });
    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ unit: null });

    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);
    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ amount: 2, unit: "cup" });
  });

  it("emits nothing for untouched seeded rows when the units map arrives or on re-render", () => {
    unitsQuery.now = { units: {}, isLoading: true };
    const onChange = vi.fn();
    const seeded = [
      { ingredientName: "garlic", amount: 1, unit: "c", order: 0, systemUsed: "metric" as const },
    ];
    const { rerender } = render(<IngredientInput ingredients={seeded} onChange={onChange} />);

    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={seeded} onChange={onChange} />);
    rerender(<IngredientInput ingredients={seeded} onChange={onChange} />);

    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows each row's food icon once the name names a known food, and a heading none", () => {
    foods.set("pinto beans", "pinto-food");

    render(
      <IngredientInput
        ingredients={[
          { ingredientName: "# Beans", amount: null, unit: null, order: 0, systemUsed: "metric" },
          {
            ingredientName: "pinto beans",
            amount: null,
            unit: null,
            order: 1,
            systemUsed: "metric",
          },
          { ingredientName: "kohlrabi", amount: null, unit: null, order: 2, systemUsed: "metric" },
        ]}
        onChange={vi.fn()}
      />
    );

    // The heading has no slot; the trailing empty row keeps its placeholder.
    expect(screen.getAllByTestId("row-icon").map((icon) => icon.dataset.food)).toEqual([
      "pinto-food",
      "",
      "",
    ]);
  });

  it("seeds a row in the reader's amount display, and emits nothing for it", () => {
    preferences.amountDisplay = "fraction";
    const onChange = vi.fn();

    render(
      <IngredientInput
        ingredients={[
          {
            ingredientName: "Milch",
            amount: 1.5,
            amountMax: 2,
            unit: "cup",
            order: 0,
            systemUsed: "metric",
          },
        ]}
        onChange={onChange}
      />
    );

    expect(screen.getAllByRole("textbox")[0]).toHaveValue("1 ½ – 2 cup Milch");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("emits parsed lines as soon as a row is typed, without blur or timers", () => {
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    const onChange = vi.fn();

    render(<IngredientInput ingredients={[]} onChange={onChange} />);
    fireEvent.change(screen.getByPlaceholderText("placeholder"), {
      target: { value: "200 g pinto beans" },
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall?.[0]).toEqual([
      expect.objectContaining({ amount: 200, unit: "gram", ingredientName: "pinto beans" }),
    ]);
  });

  it("emits updated lines as soon as a row is removed, without waiting on timers", () => {
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    const onChange = vi.fn();
    const onLinesMoved = vi.fn();

    render(
      <IngredientInput
        ingredients={[
          { ingredientName: "flour", amount: 200, unit: "gram", order: 0, systemUsed: "metric" },
          { ingredientName: "sugar", amount: 50, unit: "gram", order: 1, systemUsed: "metric" },
        ]}
        onChange={onChange}
        onLinesMoved={onLinesMoved}
      />
    );

    fireEvent.click(screen.getAllByRole("button")[0]!);

    expect(onLinesMoved).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall?.[0]).toEqual([
      expect.objectContaining({ ingredientName: "sugar", amount: 50, unit: "gram", order: 0 }),
    ]);
  });

  it("emits updated lines as soon as rows are reordered, without waiting on timers", () => {
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    const onChange = vi.fn();
    const onLinesMoved = vi.fn();

    render(
      <IngredientInput
        ingredients={[
          { ingredientName: "flour", amount: 200, unit: "gram", order: 0, systemUsed: "metric" },
          { ingredientName: "sugar", amount: 50, unit: "gram", order: 1, systemUsed: "metric" },
        ]}
        onChange={onChange}
        onLinesMoved={onLinesMoved}
      />
    );

    act(() => {
      reorderGroup.onReorder!([
        reorderGroup.values[1],
        reorderGroup.values[0],
        reorderGroup.values[2],
      ]);
    });

    expect(onLinesMoved).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall?.[0]).toEqual([
      expect.objectContaining({ ingredientName: "sugar", order: 0 }),
      expect.objectContaining({ ingredientName: "flour", order: 1 }),
    ]);
  });
});
