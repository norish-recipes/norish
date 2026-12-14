// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";

const field = vi.hoisted(() => ({ draft: "oil", typed: "oil" }));
const kept = vi.hoisted(() => ({ items: [] as PantryIngredientDto[] }));
const window = vi.hoisted(() => ({ fontScale: 1 }));
const push = vi.hoisted(() => vi.fn());
const keep = vi.hoisted(() => vi.fn());
const keepPlain = vi.hoisted(() => vi.fn());
const successNotification = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => ({ useWindowDimensions: () => window }));
vi.mock("@/lib/window-layout", () => ({ useWindowLayout: () => ({ unfolded: false }) }));
vi.mock("@/lib/haptics", () => ({ successNotification }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");

  return { useSpellingRules: () => spellingRules({}) };
});
vi.mock("@norish/shared-react/platform", () => ({
  usePlatform: () => ({ toast: { show: vi.fn() } }),
}));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: () => undefined,
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-groceries-query", () => ({
  useOnTheList: () => [],
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the hook the barrel hides, over the list this file mocks by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-foods")),
  usePantryField: () => ({
    ...field,
    setDraft: vi.fn(),
    canAdd: true,
    keep,
    keepPlain,
  }),
  usePantryQuery: () => ({ items: kept.items, isRead: true, isUnavailable: false }),
  usePantrySuggestions: () => ({ suggestions: [] }),
  usePutOnTheList: () => ({ put: vi.fn() }),
}));

const { usePantryScreen } = await import("../hooks/use-pantry-screen");

const flour: PantryIngredientDto = {
  id: "p1",
  userId: "u",
  ingredientId: "i1",
  name: "flour",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
};

describe("the Pantry field", () => {
  beforeEach(() => {
    Object.assign(field, { draft: "oil", typed: "oil" });
    kept.items = [];
    window.fontScale = 1;
    vi.clearAllMocks();
  });

  it.each([
    ["2 kg flour", "flour", "note"],
    ["12/31/2026", "", "note"],
    ["flour", "flour", "foods"],
    ["", "", "foods"],
  ])("filters by the text as typed, not the food it reads: %s", (draft, typed, shown) => {
    kept.items = [flour];
    Object.assign(field, { draft, typed });
    const { result } = renderHook(() => usePantryScreen());

    expect(result.current.rows.map((row) => row.type)).toEqual([shown]);
  });

  it("narrows to the foods it finds by any entry, each with all of its entries", () => {
    const milk = { ...flour, id: "p2", ingredientId: "i2", name: "milk" };

    kept.items = [flour, { ...flour, id: "p3" }, milk];
    const shown = (draft: string) => {
      Object.assign(field, { draft, typed: draft });

      return renderHook(() => usePantryScreen()).result.current.rows.flatMap((row) =>
        row.type === "foods" ? row.foods.map(({ food }) => food.entries.map(({ id }) => id)) : []
      );
    };

    expect(shown("")).toEqual([["p1", "p3"], ["p2"]]);
    expect(shown("FLO")).toEqual([["p1", "p3"]]);
    expect(shown("tea")).toEqual([]);
    expect(keep).not.toHaveBeenCalled();
    expect(keepPlain).not.toHaveBeenCalled();
  });

  it("puts two cards a row, and one at an accessibility text size", () => {
    kept.items = [flour, { ...flour, id: "p2", ingredientId: "i2", name: "milk" }];
    Object.assign(field, { draft: "", typed: "" });
    const cardsARow = () =>
      renderHook(() => usePantryScreen()).result.current.rows.map((row) =>
        row.type === "foods" ? row.foods.length : 0
      );

    expect(cardsARow()).toEqual([2]);
    window.fontScale = 1.5;
    expect(cardsARow()).toEqual([1, 1]);
  });

  it("keeps a suggested food plain from its row", () => {
    const { result } = renderHook(() => usePantryScreen());

    act(() => result.current.actions.keep({ ingredientId: "i1", name: "Olives" }));

    expect(keepPlain).toHaveBeenCalledWith({ ingredientId: "i1", name: "Olives" });
    expect(keep).not.toHaveBeenCalled();
    expect(successNotification).toHaveBeenCalledOnce();
  });

  it("opens a food, or its restock, on the food sheet", () => {
    const { result } = renderHook(() => usePantryScreen());

    act(() => result.current.actions.open(flour));
    act(() => result.current.actions.open(flour, true));

    expect(push.mock.calls.map(([to]) => to.params)).toEqual([
      { id: "p1" },
      { id: "p1", restock: "1" },
    ]);
  });
});
