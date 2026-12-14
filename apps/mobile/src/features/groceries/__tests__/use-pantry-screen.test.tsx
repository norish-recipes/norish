// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const keep = vi.hoisted(() => vi.fn());
const keepPlain = vi.hoisted(() => vi.fn());
const successNotification = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => ({ useWindowDimensions: () => ({ fontScale: 1 }) }));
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
vi.mock("@norish/shared-react/groceries", () => ({
  useOnTheList: () => [],
  usePantryField: () => ({
    draft: "oil",
    setDraft: vi.fn(),
    typed: "oil",
    canAdd: true,
    keep,
    keepPlain,
  }),
  usePantryQuery: () => ({ items: [], isRead: true, isUnavailable: false }),
  usePantrySuggestions: () => ({ suggestions: [] }),
  usePutOnTheList: () => ({ put: vi.fn() }),
}));

const { usePantryScreen } = await import("../hooks/use-pantry-screen");

describe("the Pantry field", () => {
  it("only narrows: it holds the text and adds nothing", () => {
    const { result } = renderHook(() => usePantryScreen());

    expect(Object.keys(result.current.field)).toEqual(["draft", "setDraft"]);
    expect(keep).not.toHaveBeenCalled();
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
    const item = { id: "p1" } as never;

    act(() => result.current.actions.open(item));
    act(() => result.current.actions.open(item, true));

    expect(push.mock.calls.map(([to]) => to.params)).toEqual([
      { id: "p1" },
      { id: "p1", restock: "1" },
    ]);
  });
});
