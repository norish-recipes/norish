// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";

import { picks } from "../../../../__tests__/mocks/plan-sheet";

const held = vi.hoisted(() => ({
  items: [] as PlannedItemFromQuery[],
  saveItem: vi.fn(),
  deleteItem: vi.fn(),
  confirm: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  // The Reader's household; another's entry is on a shared plan.
  household: "household",
  // Whether the Reader may use the entry's recipe, not only view it.
  mayUse: true,
}));

vi.mock("@/lib/window-layout", () => ({ useWindowSize: () => ({ width: 402, height: 874 }) }));
vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock(
  "react-native",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).reactNative
);
vi.mock(
  "heroui-native",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).heroui
);
vi.mock(
  "@expo/ui/swift-ui",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).swiftUi
);
vi.mock(
  "@expo/ui/swift-ui/modifiers",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).swiftUiModifiers
);
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CardRow: ({ testID, onPress }: { testID: string; onPress: () => void }) => (
    <button data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("@/components/planned-thumb", () => ({ PlannedThumb: () => null }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => null }));
vi.mock(
  "@/components/segmented",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).segmentedMock
);
vi.mock(
  "@/components/sheet",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).sheet
);
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => held.confirm }));
vi.mock(
  "react-intl",
  async () => (await import("../../../../__tests__/mocks/plan-sheet")).reactIntl
);
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "note-1" }),
  useRouter: () => ({ back: held.back, replace: held.replace, push: held.push }),
  router: { back: held.back, replace: held.replace, canGoBack: () => true },
  useIsFocused: () => true,
}));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => "2026-11-12" }));
vi.mock("@norish/shared-react/recipes", () => ({ useMayUseRecipe: () => held.mayUse }));
// The draft is the real one; only the writes it hands to are held.
vi.mock("@norish/shared-react/calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/calendar")>()),
  useCalendarMutations: () => ({ saveItem: held.saveItem, deleteItem: held.deleteItem }),
  useCalendarRangeQuery: () => ({
    calendarData: { "2026-11-12": held.items },
    isRead: true,
    range: { startISO: "2026-10-29", endISO: "2026-11-26" },
  }),
  usePlannedItemText: () => (item: PlannedItemFromQuery) => ({ title: item.title, subtitle: null }),
  usePlanRights: () => ({
    isLoading: false,
    ofEntry: (item: PlannedItemFromQuery) => ({ canChange: item.householdId === held.household }),
  }),
}));

vi.mock("@/components/meal-servings", () => ({
  MealServingsRow: ({
    servings,
    testID,
    onChange,
  }: {
    servings: number;
    testID: string;
    onChange: (servings: number) => void;
  }) => (
    <button data-testid={testID} type="button" onClick={() => onChange(servings + 1)}>
      {servings}
    </button>
  ),
}));

const { PlannedItemScreen } = await import("../screens/planned-item-screen");
const { useSheetExit } = await import("@/lib/after-sheet");

const note: PlannedItemFromQuery = {
  id: "note-1",
  householdId: "household",
  joinedHouseholdId: null,
  userId: "u1",
  date: "2026-11-12",
  slot: "Lunch",
  sortOrder: 0,
  itemType: "note",
  recipeId: null,
  title: "Leftovers",
  recipeName: null,
  recipeImage: null,
  servings: null,
  recipeServings: null,
  calories: null,
  version: 1,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

describe("PlannedItemScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.items = [note];
    held.mayUse = true;
  });

  it("saves a note's text, day and slot as one change, and writes nothing before Save", () => {
    render(<PlannedItemScreen />);
    const save = screen.getByTestId("planned-item-confirm");

    expect(screen.getByTestId("planned-item-note")).toHaveProperty("value", "Leftovers");
    expect(save).toHaveProperty("disabled", true);

    fireEvent.change(screen.getByTestId("planned-item-note"), { target: { value: " Leek soup " } });
    fireEvent.click(screen.getByTestId("planned-item-day-3"));
    fireEvent.click(screen.getByTestId("planned-item-slot-Dinner"));

    expect(held.saveItem).not.toHaveBeenCalled();
    expect(save).toHaveProperty("disabled", false);

    fireEvent.click(save);

    expect(held.saveItem).toHaveBeenCalledTimes(1);
    expect(held.saveItem).toHaveBeenCalledWith("note-1", {
      title: "Leek soup",
      date: "2026-11-15",
      slot: "Dinner",
    });
    expect(held.back).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Save tapped twice", () => fireEvent.click(screen.getByTestId("planned-item-confirm"))],
    [
      "Return, then Save",
      () => fireEvent.keyDown(screen.getByTestId("planned-item-note"), { key: "Enter" }),
    ],
  ])("writes and goes back once for %s", (_, first) => {
    render(<PlannedItemScreen />);
    fireEvent.change(screen.getByTestId("planned-item-note"), { target: { value: "Leek soup" } });
    first();
    fireEvent.click(screen.getByTestId("planned-item-confirm"));

    expect(held.saveItem).toHaveBeenCalledTimes(1);
    expect(held.back).toHaveBeenCalledTimes(1);
  });

  it("moves to a day the date picker picks, beyond the strip", () => {
    render(<PlannedItemScreen />);
    act(() => picks.date(new Date(2027, 2, 24, 9, 30)));
    fireEvent.click(screen.getByTestId("planned-item-confirm"));

    expect(held.saveItem).toHaveBeenCalledWith("note-1", {
      date: "2027-03-24",
    });
  });

  it("keeps Save disabled when a change is put back", () => {
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-slot-Dinner"));
    fireEvent.click(screen.getByTestId("planned-item-slot-Lunch"));

    expect(screen.getByTestId("planned-item-confirm")).toHaveProperty("disabled", true);
  });

  it("has no text to edit for a recipe, but moves it on Save", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1" }];
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-slot-Snack"));
    fireEvent.click(screen.getByTestId("planned-item-confirm"));

    expect(screen.queryByTestId("planned-item-note")).toBeNull();
    expect(held.saveItem).toHaveBeenCalledWith("note-1", {
      slot: "Snack",
    });
  });

  it("follows a housemate's change while untouched, and then saves only what was touched", () => {
    const { rerender } = render(<PlannedItemScreen />);

    held.items = [{ ...note, title: "Pea soup", slot: "Dinner", version: 2 }];
    rerender(<PlannedItemScreen />);

    expect(screen.getByTestId("planned-item-note")).toHaveProperty("value", "Pea soup");
    expect(screen.getByTestId("planned-item-confirm")).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByTestId("planned-item-day-1"));
    fireEvent.click(screen.getByTestId("planned-item-confirm"));

    expect(held.saveItem).toHaveBeenCalledExactlyOnceWith("note-1", { date: "2026-11-13" });
  });

  it("offers nothing for a shared plan's entry, and closes", () => {
    held.items = [{ ...note, householdId: "smiths", itemType: "recipe", recipeId: "r1" }];
    render(<PlannedItemScreen />);

    for (const action of [
      "common.actions.remove",
      "recipes.actions.shareLink",
      "navbar.nav.groceries",
    ]) {
      expect(screen.queryByTestId(`planned-item-action-${action}`)).toBeNull();
    }
    expect(screen.queryByTestId("planned-item-confirm")).toBeNull();
    expect(held.back).toHaveBeenCalledTimes(1);
  });

  it("offers no Share link once its recipe is only viewed, and still moves and removes", () => {
    held.mayUse = false;
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1" }];
    render(<PlannedItemScreen />);

    expect(screen.queryByTestId("planned-item-action-recipes.actions.shareLink")).toBeNull();
    expect(screen.getByTestId("planned-item-action-common.actions.remove")).toBeTruthy();
    expect(screen.getByTestId("planned-item-recipe")).toBeTruthy();
  });

  it("removes only once the confirm is accepted", () => {
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-action-common.actions.remove"));

    expect(held.confirm).toHaveBeenCalledTimes(1);
    expect(held.deleteItem).not.toHaveBeenCalled();

    held.confirm.mock.calls[0]![0].onConfirm();

    expect(held.deleteItem).toHaveBeenCalledWith("note-1");
  });

  it("changes a recipe's servings, saved as one write", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1", servings: 4, recipeServings: 4 }];
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-servings"));
    fireEvent.click(screen.getByTestId("planned-item-confirm"));

    expect(held.saveItem).toHaveBeenCalledExactlyOnceWith("note-1", { servings: 5 });
  });

  it("opens the recipe once from its row, double-tapped, after the sheet has gone", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1" }];
    const sheet = render(<PlannedItemScreen />);

    expect(screen.queryByTestId("planned-item-action-calendar.timeline.goToRecipe")).toBeNull();

    const stack = renderHook(() => useSheetExit());

    act(() => stack.result.current());
    fireEvent.click(screen.getByTestId("planned-item-recipe"));
    fireEvent.click(screen.getByTestId("planned-item-recipe"));

    expect(held.back).toHaveBeenCalledOnce();
    expect(held.push).not.toHaveBeenCalled();

    sheet.unmount();
    act(() => stack.result.current());

    expect(held.push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/recipe/[id]",
      params: { id: "r1" },
    });
    stack.unmount();
  });

  it("shows a recipe the household may not view by its title alone, and still moves it", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: null, title: null, recipeName: "Stew" }];
    render(<PlannedItemScreen />);

    expect(screen.queryByTestId("planned-item-recipe")).toBeNull();
    expect(screen.queryByTestId("planned-item-note")).toBeNull();
    expect(screen.getByTestId("planned-item-recipe-title-only")).toBeTruthy();
    // Its servings are not known here, so none are shown to change.
    expect(screen.queryByTestId("planned-item-servings")).toBeNull();

    fireEvent.click(screen.getByTestId("planned-item-slot-Snack"));
    fireEvent.click(screen.getByTestId("planned-item-confirm"));
    expect(held.saveItem).toHaveBeenCalledWith("note-1", { slot: "Snack" });
  });

  it("has no recipe row for a note", () => {
    render(<PlannedItemScreen />);

    expect(screen.queryByTestId("planned-item-recipe")).toBeNull();
  });

  it("opens a planned recipe's groceries in its place, for this meal at its servings", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1", servings: 6 }];
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-action-navbar.nav.groceries"));

    expect(held.replace).toHaveBeenCalledWith({
      pathname: "/calendar/add-to-groceries",
      params: { recipeId: "r1", plannedItemId: "note-1", servings: 6 },
    });
  });

  it("saves what changed as Save does, then opens the groceries at the new servings", () => {
    held.items = [{ ...note, itemType: "recipe", recipeId: "r1", servings: 4, recipeServings: 4 }];
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-slot-Dinner"));
    fireEvent.click(screen.getByTestId("planned-item-servings"));
    fireEvent.click(screen.getByTestId("planned-item-servings"));
    fireEvent.click(screen.getByTestId("planned-item-action-navbar.nav.groceries"));

    expect(held.saveItem).toHaveBeenCalledExactlyOnceWith("note-1", {
      slot: "Dinner",
      servings: 6,
    });
    expect(held.replace).toHaveBeenCalledExactlyOnceWith({
      pathname: "/calendar/add-to-groceries",
      params: { recipeId: "r1", plannedItemId: "note-1", servings: 6 },
    });
    expect(held.back).not.toHaveBeenCalled();
  });

  it("opens a planned recipe's Share Links in its place; a note has none", () => {
    const { unmount } = render(<PlannedItemScreen />);

    expect(screen.queryByTestId("planned-item-action-recipes.actions.shareLink")).toBeNull();
    unmount();

    held.items = [{ ...note, itemType: "recipe", recipeId: "r1" }];
    render(<PlannedItemScreen />);
    fireEvent.click(screen.getByTestId("planned-item-action-recipes.actions.shareLink"));

    expect(held.replace).toHaveBeenCalledWith({
      pathname: "/calendar/share",
      params: { id: "note-1" },
    });
  });
});
