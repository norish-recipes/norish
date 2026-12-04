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
  // Unit ids as written; the translation is the shared formatter's, tested there.
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string | null | undefined) => unit ?? "" }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

// Drag-and-drop is irrelevant here, and the real library needs layout
// measurements jsdom cannot provide.
vi.mock("motion/react", () => ({
  Reorder: {
    Group: ({ children }: { children?: React.ReactNode }) => <ul>{children}</ul>,
    Item: ({ children }: { children?: React.ReactNode }) => <li>{children}</li>,
  },
  useDragControls: () => ({ start: () => undefined }),
}));

describe("IngredientInput", () => {
  afterEach(() => {
    vi.useRealTimers();
    unitsQuery.now = { units: {}, isLoading: false };
  });

  it("parses a row typed before the units loaded again once they have", () => {
    unitsQuery.now = { units: {}, isLoading: true };
    const onChange = vi.fn();
    const { rerender } = render(<IngredientInput ingredients={[]} onChange={onChange} />);
    const input = screen.getByPlaceholderText("placeholder");

    fireEvent.change(input, { target: { value: "2 Tassen Mehl" } });
    fireEvent.blur(input);
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);

    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({
      amount: 2,
      unit: "cup",
      ingredientName: "Mehl",
    });
  });

  it("parses a row typed while the units query is paused once they arrive", () => {
    // A paused or errored first fetch is not loading, yet its map is still empty.
    unitsQuery.now = { units: {}, isLoading: false };
    const onChange = vi.fn();
    const { rerender } = render(<IngredientInput ingredients={[]} onChange={onChange} />);
    const input = screen.getByPlaceholderText("placeholder");

    fireEvent.change(input, { target: { value: "2 Tassen Mehl" } });
    fireEvent.blur(input);
    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ unit: null });

    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);
    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ amount: 2, unit: "cup" });
  });

  it("parses a pending row with the map that arrived before its delay ran out", () => {
    vi.useFakeTimers();
    unitsQuery.now = { units: {}, isLoading: true };
    const onChange = vi.fn();
    const { rerender } = render(<IngredientInput ingredients={[]} onChange={onChange} />);

    fireEvent.change(screen.getByPlaceholderText("placeholder"), {
      target: { value: "2 Tassen Mehl" },
    });
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    rerender(<IngredientInput ingredients={[]} onChange={onChange} />);
    act(() => vi.advanceTimersByTime(300));

    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ amount: 2, unit: "cup" });
  });

  it("never lets a pending parse write older rows over a blurred newer one", () => {
    vi.useFakeTimers();
    unitsQuery.now = { units: defaultUnits as UnitsMap, isLoading: false };
    const onChange = vi.fn();

    render(<IngredientInput ingredients={[]} onChange={onChange} />);
    const input = screen.getByPlaceholderText("placeholder");

    fireEvent.change(input, { target: { value: "2 cups flour" } });
    act(() => vi.advanceTimersByTime(100));
    fireEvent.change(input, { target: { value: "2 cups flour, sifted" } });
    fireEvent.blur(input);
    act(() => vi.advanceTimersByTime(200));

    expect(onChange.mock.lastCall?.[0][0].ingredientName).toContain("sifted");
  });

  it("commits the parsed ingredient on blur without waiting out the debounce", () => {
    const onChange = vi.fn();

    render(<IngredientInput ingredients={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText("placeholder");

    fireEvent.change(input, { target: { value: "200 g pinto beans" } });
    expect(onChange).not.toHaveBeenCalled();

    // Blur must commit synchronously: a submit click lands within the debounce
    // window, and the row it blurs may otherwise never reach the form.
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledTimes(1);

    const rows = onChange.mock.calls[0]![0];

    expect(rows).toHaveLength(1);
    expect(rows[0].ingredientName).toContain("pinto beans");
  });

  it("still commits through the debounce while the field stays focused", () => {
    vi.useFakeTimers();

    const onChange = vi.fn();

    render(<IngredientInput ingredients={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText("placeholder");

    fireEvent.change(input, { target: { value: "200 g pinto beans" } });
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0][0].ingredientName).toContain("pinto beans");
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
});
