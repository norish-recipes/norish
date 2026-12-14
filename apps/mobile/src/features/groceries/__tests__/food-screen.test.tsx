// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = {
    items: [] as { id: string; ingredientId: string; name: string; localeNames: object }[],
    onList: true,
    groceriesKnown: true,
  };

  return {
    state,
    back: vi.fn(),
    saved: vi.fn(),
    put: vi.fn(),
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => void listeners.delete(listener);
    },
    remove: (id: string) => {
      state.items = state.items.filter((item) => item.id !== id);
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const box = ({ children }: { children?: React.ReactNode }) =>
    createElement("div", null, children);

  return { Text: box, View: box };
});
vi.mock("@/components/sheet", () => {
  const Sheet = ({
    children,
    name,
    confirm,
  }: {
    children: React.ReactNode;
    name: string;
    confirm?: { onPress: () => void; disabled?: boolean };
  }) => (
    <div>
      {children}
      <button data-testid={`${name}-close`} type="button" onClick={() => store.back()} />
      {confirm ? (
        <button
          data-testid={`${name}-confirm`}
          disabled={confirm.disabled}
          type="button"
          onClick={confirm.onPress}
        />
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

  return { useRouter: () => router, useLocalSearchParams: () => ({ id: "p1" }) };
});
vi.mock("@/components/pill-button", () => ({
  PillButton: ({
    label,
    testID,
    onPress,
    disabled,
  }: {
    label: string;
    testID: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button data-testid={testID} disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  CardRow: ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div>
      {label}
      {children}
    </div>
  ),
}));
vi.mock("@norish/shared-react/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return { useSpellingRules: () => BASE_SPELLING_RULES };
});
vi.mock("@norish/shared-react/groceries", async () => {
  const { useState } = await import("react");

  return {
    // The draft's own logic is tested with the hook; this keeps its shape.
    usePantryFoodDraft: () => {
      const [keep, setKeep] = useState(true);
      const [inGroceries, setInGroceries] = useState(store.state.onList);

      return {
        keep,
        inGroceries,
        groceriesKnown: store.state.groceriesKnown,
        dirty: !keep || inGroceries !== store.state.onList,
        setKeep,
        setInGroceries,
        save: () => {
          store.saved({ keep, inGroceries });
          if (inGroceries && !store.state.onList) store.put("p1");
          if (!keep) store.remove("p1");
        },
      };
    },
    usePantryQuery: () => ({
      items: useSyncExternalStore(store.subscribe, () => store.state.items),
      isRead: true,
    }),
  };
});

const { FoodScreen } = await import("../screens/food-screen");

describe("the food sheet", () => {
  beforeEach(() => {
    store.back.mockClear();
    store.saved.mockClear();
    store.put.mockClear();
    store.state.onList = true;
    store.state.groceriesKnown = true;
    store.state.items = [{ id: "p1", ingredientId: "i1", name: "Salt", localeNames: {} }];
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

  it("closes when a housemate takes the food out", () => {
    render(<FoodScreen />);
    act(() => store.remove("p1"));

    expect(store.back).toHaveBeenCalledTimes(1);
  });
});
