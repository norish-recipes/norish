// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryListState } from "../hooks/use-grocery-list-state";

// The page's one scroll, which the switch rides.
const scroll = vi.hoisted(() => {
  let scrolled: number | null = null;

  return {
    scrolled: { get: () => scrolled, set: (to: number | null) => (scrolled = to) },
    onScroll: undefined,
    barBottom: 100,
  };
});

const windowed = vi.hoisted(() => ({ unfolded: false }));
const awake = vi.hoisted(() => ({ keepOn: false, focused: true, held: new Set<string>() }));

vi.mock("expo-router", () => ({ useIsFocused: () => awake.focused }));
vi.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: (tag: string) => Promise.resolve(awake.held.add(tag)),
  deactivateKeepAwake: (tag: string) => awake.held.delete(tag),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: () => [awake.keepOn, vi.fn()],
}));

vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() =>
    windowed.unfolded ? [951, 669, 84] : [402, 874, 0]
  )
);

vi.mock("@/components/side-bar-items", () => ({ PageActionBarItem: () => null }));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    View: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
  };
});
vi.mock("react-native-reanimated", async () => {
  const reanimated = await import("../../../../__tests__/mocks/reanimated");
  const builder = () => ({ springify: () => builder() });

  return {
    ...reanimated,
    LayoutAnimationConfig: ({ children }: { children: React.ReactNode }) => children,
    SlideInLeft: builder(),
    SlideInRight: builder(),
    SlideOutLeft: builder(),
    SlideOutRight: builder(),
  };
});
vi.mock("@/lib/motion/spring", () => ({ sprung: <T,>(builder: T) => builder }));
vi.mock("@/lib/use-tab-scroll", () => ({ useTabScroll: () => scroll }));
vi.mock("@norish/shared-react/config", () => ({ useIngredientsSubscription: () => undefined }));
vi.mock("@norish/shared-react/groceries", () => ({
  useGroceriesSubscription: () => undefined,
  useStoreAislesSubscription: () => undefined,
  useStorePricesSubscription: () => undefined,
  useStoresSubscription: () => undefined,
}));
// The Pantry's field, as the real hook holds it.
vi.mock("../hooks/use-pantry-screen", async () => {
  const { useState } = await import("react");

  return {
    usePantryScreen: () => {
      const [draft, setDraft] = useState("");

      return { field: { draft, setDraft } };
    },
  };
});
// A tap folds the Markt Store.
vi.mock("../components/grocery-list-section", () => ({
  GroceryListSection: ({
    state,
    headerItems,
  }: {
    state: GroceryListState;
    headerItems?: unknown[];
  }) => (
    <p
      data-header-items={headerItems?.length ?? 0}
      data-collapsed={[...state.collapsed].join()}
      data-testid="list-section"
      onClick={() => state.setCollapsed(new Set(["markt"]))}
    />
  ),
}));
// A tap types "oil" in the field.
vi.mock("../components/pantry-section", () => ({
  PantrySection: ({
    pantry,
  }: {
    pantry: { field: { draft: string; setDraft: (text: string) => void } };
  }) => (
    <p
      data-draft={pantry.field.draft}
      data-testid="pantry-section"
      onClick={() => pantry.field.setDraft("oil")}
    />
  ),
}));
vi.mock("../components/list-switch", () => ({
  listSwitchItem: () => ({ type: "custom" }),
  ListSwitch: ({ section, onChange }: { section: string; onChange: (to: string) => void }) => (
    <button
      data-section={section}
      data-testid="switch"
      onClick={() => onChange(section === "list" ? "pantry" : "list")}
    />
  ),
}));

const { GroceriesScreen } = await import("../screens/groceries-screen");
const { showGroceriesSection } = await import("@/lib/groceries-section");

describe("the Groceries page", () => {
  beforeEach(() => {
    windowed.unfolded = false;
    awake.keepOn = false;
    awake.focused = true;
    act(() => showGroceriesSection("list"));
    scroll.scrolled.set(null);
  });

  it("moves the switch into the bar on an unfolded Duo", () => {
    windowed.unfolded = true;
    render(<GroceriesScreen />);

    expect(screen.queryByTestId("switch")).toBeNull();
    expect(screen.getByTestId("list-section").getAttribute("data-header-items")).toBe("1");
  });

  it("mounts only the shown section, the switch swapping one for the other", () => {
    render(<GroceriesScreen />);

    expect(screen.getByTestId("list-section")).not.toBeNull();
    expect(screen.queryByTestId("pantry-section")).toBeNull();
    expect(screen.getByTestId("switch").getAttribute("data-section")).toBe("list");

    fireEvent.click(screen.getByTestId("switch"));

    expect(screen.getByTestId("pantry-section")).not.toBeNull();
    expect(screen.queryByTestId("list-section")).toBeNull();

    fireEvent.click(screen.getByTestId("switch"));

    expect(screen.getByTestId("list-section")).not.toBeNull();
  });

  it("starts the switch at the top with the new section, which opens at its top", () => {
    render(<GroceriesScreen />);
    scroll.scrolled.set(30);

    fireEvent.click(screen.getByTestId("switch"));

    expect(scroll.scrolled.get()).toBeNull();
  });

  it("starts the switch at the top when a link shows the Pantry", () => {
    render(<GroceriesScreen />);
    scroll.scrolled.set(30);

    act(() => showGroceriesSection("pantry"));

    expect(scroll.scrolled.get()).toBeNull();
  });

  it("keeps the list's folds and the Pantry's field across switches", () => {
    render(<GroceriesScreen />);

    fireEvent.click(screen.getByTestId("list-section"));
    fireEvent.click(screen.getByTestId("switch"));
    fireEvent.click(screen.getByTestId("pantry-section"));
    fireEvent.click(screen.getByTestId("switch"));

    expect(screen.getByTestId("list-section").getAttribute("data-collapsed")).toBe("markt");

    fireEvent.click(screen.getByTestId("switch"));

    expect(screen.getByTestId("pantry-section").getAttribute("data-draft")).toBe("oil");
  });

  it("keeps its section across a remount", () => {
    const { unmount } = render(<GroceriesScreen />);

    fireEvent.click(screen.getByTestId("switch"));
    unmount();
    render(<GroceriesScreen />);

    expect(screen.getByTestId("pantry-section")).not.toBeNull();
  });

  it("keeps the screen on only when asked, and lets go once left", () => {
    const view = render(<GroceriesScreen />);
    expect(awake.held.size).toBe(0);

    awake.keepOn = true;
    view.rerender(<GroceriesScreen />);
    expect(awake.held.size).toBe(1);

    awake.focused = false;
    view.rerender(<GroceriesScreen />);
    expect(awake.held.size).toBe(0);
  });
});
