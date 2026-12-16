// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = {
    items: [] as {
      id: string;
      ingredientId: string;
      name: string;
      localeNames: object;
      amount: number | null;
      unit: null;
      expiryDate: string | null;
      runOut: boolean;
    }[],
    onList: true,
    groceriesKnown: true,
  };

  return {
    state,
    back: vi.fn(),
    saved: vi.fn(),
    put: vi.fn(),
    edited: vi.fn(),
    restocked: vi.fn(),
    params: { id: "p1" } as { id: string; restock?: string },
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => void listeners.delete(listener);
    },
    set: (items: typeof state.items) => {
      state.items = items;
      listeners.forEach((listener) => listener());
    },
    remove(id: string) {
      this.set(state.items.filter((item) => item.id !== id));
    },
  };
});

const keyboard = vi.hoisted(() => ({ up: false, hidden: new Set<() => void>() }));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const Keyboard = {
    isVisible: () => keyboard.up,
    dismiss: () => undefined,
    addListener: (_: string, listener: () => void) => {
      keyboard.hidden.add(listener);

      return { remove: () => keyboard.hidden.delete(listener) };
    },
  };
  const box = ({ children }: { children?: React.ReactNode }) =>
    createElement("div", null, children);

  return { Keyboard, Text: box, View: box, useWindowDimensions: () => ({ fontScale: 1 }) };
});
vi.mock("@/components/sheet", () => {
  const Sheet = ({
    children,
    name,
    confirm,
    onClose,
  }: {
    children: React.ReactNode;
    name: string;
    confirm?: { label: string; onPress: () => void; disabled?: boolean };
    onClose?: () => void;
  }) => (
    <div>
      {children}
      <button
        data-testid={`${name}-close`}
        type="button"
        onClick={() => (onClose ? onClose() : store.back())}
      />
      {confirm ? (
        <button
          data-testid={`${name}-confirm`}
          disabled={confirm.disabled}
          type="button"
          onClick={confirm.onPress}
        >
          {confirm.label}
        </button>
      ) : null}
    </div>
  );

  return {
    Sheet,
    FitSheet: Sheet,
    SheetBody: ({ children }: { children: React.ReactNode }) => children,
  };
});
vi.mock("expo-router", () => {
  const router = { back: store.back };

  return { useRouter: () => router, useLocalSearchParams: () => store.params };
});
vi.mock("@/components/pill-button", () => ({
  PillButton: ({
    label,
    accessibilityLabel,
    testID,
    onPress,
    disabled,
  }: {
    label: string;
    accessibilityLabel?: string;
    testID: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button
      aria-label={accessibilityLabel}
      data-testid={testID}
      disabled={disabled}
      onClick={onPress}
    >
      {label}
    </button>
  ),
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("../components/stock-fields", () => ({ StockFields: () => null }));
vi.mock("@/hooks/use-pantry-stock-text", async () => {
  const { createPantryStockText } = await import("@norish/shared/lib/pantry-stock-text");

  return {
    EXPIRY_TONE_CLASS: {},
    usePantryStockText: () =>
      createPantryStockText({
        locale: "en",
        today: "2026-12-14",
        say: (message, values) => [message, ...Object.values(values ?? {})].join(" "),
        formatAmountUnit: (amount) => (amount === null ? "" : `${amount}x`),
      }),
  };
});
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  CardRow: ({
    label,
    hint,
    after,
    testID,
    onPress,
    children,
  }: {
    label: React.ReactNode;
    hint?: React.ReactNode;
    after?: React.ReactNode;
    testID?: string;
    onPress?: () => void;
    children?: React.ReactNode;
  }) => (
    <div>
      <div data-testid={testID} onClick={onPress}>
        {label}
        {hint}
      </div>
      {children}
      {after}
    </div>
  ),
}));
vi.mock("@norish/shared-react/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return { useSpellingRules: () => BASE_SPELLING_RULES };
});
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-food-draft", async () => {
  const { useState } = await import("react");

  return {
    // The draft's own logic is tested with the hook; this keeps its shape.
    usePantryFoodDraft: () => {
      const [keep, setKeep] = useState(true);
      const [inGroceries, setInGroceries] = useState(store.state.onList);
      const [used, setUsedIds] = useState<string[]>([]);
      const [restock, setRestock] = useState<object | null>(null);

      return {
        keep,
        inGroceries,
        groceriesKnown: store.state.groceriesKnown,
        dirty: !keep || used.length > 0 || restock !== null || inGroceries !== store.state.onList,
        runsOut: used.length === store.state.items.length,
        restock,
        setRestock: (stock: object | null) => {
          store.restocked(stock);
          setRestock(stock);
        },
        saveRestock: (stock: object) => store.saved({ restock: stock }),
        isUsed: (id: string) => used.includes(id),
        setUsed: ({ id }: { id: string }, value: boolean) =>
          setUsedIds((ids) => (value ? [...ids, id] : ids.filter((each) => each !== id))),
        asEdited: <T,>(entry: T) => entry,
        setEdit: store.edited,
        setKeep,
        setInGroceries,
        save: () => {
          store.saved({ keep, inGroceries });
          if (inGroceries && !store.state.onList) store.put("p1");
          if (!keep) store.remove("p1");
        },
      };
    },
  };
});
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-food-view")),
  // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-open-pantry-food")),
  usePantryQuery: () => ({
    items: useSyncExternalStore(store.subscribe, () => store.state.items),
    isRead: true,
  }),
}));

const { FoodScreen } = await import("../screens/food-screen");

const entry = (
  id: string,
  over: { amount?: number; expiryDate?: string; runOut?: boolean } = {}
) => ({
  id,
  ingredientId: "i1",
  name: "Salt",
  localeNames: {},
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  ...over,
});

describe("the food sheet", () => {
  beforeEach(() => {
    store.back.mockClear();
    store.saved.mockClear();
    store.put.mockClear();
    store.state.onList = true;
    store.state.groceriesKnown = true;
    store.params = { id: "p1" };
    store.edited.mockClear();
    store.restocked.mockClear();
    store.state.items = [entry("p1")];
    keyboard.up = false;
  });

  it("shows each row's state and flips its button", () => {
    render(<FoodScreen />);
    expect(screen.getByTestId("pantry-food-keep").textContent).toBe("common.actions.remove");
    expect(screen.getByText("groceries.pantry.inYourPantry")).toBeTruthy();

    fireEvent.click(screen.getByTestId("pantry-food-keep"));
    expect(screen.getByTestId("pantry-food-keep").textContent).toBe("common.actions.add");
    expect(screen.getByText("groceries.pantry.notInYourPantry")).toBeTruthy();

    fireEvent.click(screen.getByTestId("pantry-food-groceries"));
    expect(screen.getByText("groceries.pantry.notInGroceries")).toBeTruthy();
  });

  it("keeps the groceries button off until the list has loaded", () => {
    store.state.groceriesKnown = false;
    const { rerender } = render(<FoodScreen />);
    expect(screen.getByTestId("pantry-food-groceries").hasAttribute("disabled")).toBe(true);

    store.state.groceriesKnown = true;
    rerender(<FoodScreen />);
    expect(screen.getByTestId("pantry-food-groceries").hasAttribute("disabled")).toBe(false);
  });

  it("keeps Save off until something changes", () => {
    render(<FoodScreen />);
    expect(screen.getByTestId("pantry-food-confirm").hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByTestId("pantry-food-groceries"));
    expect(screen.getByTestId("pantry-food-confirm").hasAttribute("disabled")).toBe(false);
  });

  it("closes once, not twice, when Save takes the food out", () => {
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-food-keep"));
    fireEvent.click(screen.getByTestId("pantry-food-confirm"));

    expect(store.saved).toHaveBeenCalledWith({ keep: false, inGroceries: true });
    expect(store.state.items).toHaveLength(0);
    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("applies Save once when it is tapped twice", () => {
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-food-groceries"));
    const save = screen.getByTestId("pantry-food-confirm");
    fireEvent.click(save);
    fireEvent.click(save);

    expect(store.saved).toHaveBeenCalledTimes(1);
    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("puts the food in groceries when Add on Not in groceries is saved", () => {
    store.state.onList = false;
    render(<FoodScreen />);
    expect(screen.getByText("groceries.pantry.notInGroceries")).toBeTruthy();

    fireEvent.click(screen.getByTestId("pantry-food-groceries"));
    fireEvent.click(screen.getByTestId("pantry-food-confirm"));

    expect(store.saved).toHaveBeenCalledWith({ keep: true, inGroceries: true });
    expect(store.put).toHaveBeenCalledTimes(1);
  });

  it("calls no mutation when Close follows Remove", () => {
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-food-keep"));
    fireEvent.click(screen.getByTestId("pantry-food-close"));

    expect(store.saved).not.toHaveBeenCalled();
    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("stays open as its food's entry is stored as a housemate's, which then is replaced", () => {
    store.state.items = [{ ...entry("p1"), ingredientId: "" }];
    render(<FoodScreen />);
    act(() => store.set([entry("theirs")]));
    act(() => store.set([entry("restocked")]));
    expect(store.back).not.toHaveBeenCalled();
    expect(screen.getByTestId("pantry-entry-0")).toBeTruthy();

    act(() => store.set([]));
    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("closes when a housemate takes the food out", () => {
    render(<FoodScreen />);
    act(() => store.remove("p1"));

    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("says Thrown away for an expired entry and Used for another, with Undo until Save", () => {
    store.state.items = [entry("p1", { expiryDate: "2020-01-01" }), entry("p2", { amount: 4 })];
    render(<FoodScreen />);
    const first = screen.getByTestId("pantry-entry-action-0");
    const second = screen.getByTestId("pantry-entry-action-1");

    expect(first.textContent).toBe("groceries.pantry.thrownAway");
    expect(second.textContent).toBe("groceries.pantry.used");

    fireEvent.click(second);
    expect(screen.getByTestId("pantry-entry-1").textContent).toContain("groceries.pantry.used");
    expect(second.textContent).toBe("groceries.pantry.undo");
    expect(screen.queryByText("groceries.pantry.savingRunsOut")).toBeNull();

    fireEvent.click(first);
    expect(screen.getByText("groceries.pantry.savingRunsOut")).toBeTruthy();
    fireEvent.click(first);
    expect(first.textContent).toBe("groceries.pantry.thrownAway");
    expect(store.saved).not.toHaveBeenCalled();
  });

  it("tells two entries of one amount apart by their dates in each button's label", () => {
    store.state.items = [
      entry("p1", { amount: 1, expiryDate: "2099-12-17" }),
      entry("p2", { amount: 1, expiryDate: "2099-12-19" }),
    ];
    render(<FoodScreen />);
    const label = (index: number) =>
      screen.getByTestId(`pantry-entry-action-${index}`).getAttribute("aria-label");

    expect(label(0)).toBe("groceries.pantry.used, 1x, expiresOn Dec 17, 2099");
    expect(label(1)).toBe("groceries.pantry.used, 1x, expiresOn Dec 19, 2099");
    fireEvent.click(screen.getByTestId("pantry-entry-action-1"));
    expect(label(1)).toBe("groceries.pantry.undo, 1x, expiresOn Dec 19, 2099");
  });

  it("opened by Restock, saves the restock at once and closes the sheet", () => {
    store.state.items = [entry("p1", { amount: 500, runOut: true })];
    store.params = { id: "p1", restock: "1" };
    render(<FoodScreen />);

    expect(screen.getByTestId("pantry-entry-confirm").textContent).toBe("common.actions.save");
    fireEvent.click(screen.getByTestId("pantry-entry-confirm"));
    expect(store.saved).toHaveBeenCalledWith({
      restock: { amount: 500, unit: null, expiryDate: null },
    });
    expect(store.back).toHaveBeenCalledTimes(1);
  });

  it("goes back from Restock to the food, whose own Restock is Done, held for Save", () => {
    store.state.items = [entry("p1", { amount: 500, runOut: true })];
    store.params = { id: "p1", restock: "1" };
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-entry-close"));
    expect(screen.getByText(/groceries.pantry.lastHad/)).toBeTruthy();

    fireEvent.click(screen.getByTestId("pantry-food-restock"));
    expect(screen.getByTestId("pantry-entry-confirm").textContent).toBe("common.actions.done");
    fireEvent.click(screen.getByTestId("pantry-entry-confirm"));
    expect(store.restocked).toHaveBeenCalledWith({ amount: 500, unit: null, expiryDate: null });
    expect(store.saved).not.toHaveBeenCalled();
    expect(store.back).not.toHaveBeenCalled();
  });

  it.each([
    ["Done", () => fireEvent.click(screen.getByTestId("pantry-entry-confirm"))],
    ["a housemate using it up", () => act(() => store.set([entry("p1", { runOut: true })]))],
  ])("shows the food after %s once the keyboard is down, so the sheet fits it", (_, leave) => {
    store.state.items = [entry("p1", { amount: 6 })];
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-entry-0"));
    keyboard.up = true;
    leave();
    expect(screen.queryByTestId("pantry-food-keep")).toBeNull();

    keyboard.up = false;
    act(() => keyboard.hidden.forEach((hidden) => hidden()));
    expect(screen.getByTestId("pantry-food-keep")).toBeTruthy();
    expect(screen.queryByTestId("pantry-entry-confirm")).toBeNull();
  });

  it("edits an entry on a step of its own, whose Done leads back", () => {
    store.state.items = [entry("p1", { amount: 6 })];
    render(<FoodScreen />);
    fireEvent.click(screen.getByTestId("pantry-entry-0"));
    fireEvent.click(screen.getByTestId("pantry-entry-confirm"));

    expect(store.edited).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), {
      amount: 6,
      unit: null,
      expiryDate: null,
    });
    expect(screen.getByTestId("pantry-food-keep")).toBeTruthy();
  });

  it("says a run-out food ran out, with what it last had", () => {
    store.state.items = [entry("p1", { amount: 500, runOut: true })];
    render(<FoodScreen />);

    expect(screen.getByText(/groceries.pantry.lastHad/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("pantry-food-restock"));
    expect(screen.getByTestId("pantry-entry-confirm")).toBeTruthy();
  });
});
