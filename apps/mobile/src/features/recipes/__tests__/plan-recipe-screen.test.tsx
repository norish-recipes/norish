// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({
  params: {} as { date?: string },
  today: "2026-11-15",
  planned: [] as Date[],
  recipes: [{ id: "r1", name: "Soup", image: null }],
  planRecipe: vi.fn(),
  pickDate: (_date: Date) => {},
}));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const pass = ({ children }: { children?: React.ReactNode }) => children;

  return {
    Text: ({ children }: { children?: React.ReactNode }) => createElement("span", null, children),
    // An accessible view is one element for VoiceOver, as an unmarked Pressable is.
    View: ({
      children,
      accessible,
      accessibilityLabel,
      testID,
    }: {
      children?: React.ReactNode;
      accessible?: boolean;
      accessibilityLabel?: string;
      testID?: string;
    }) =>
      accessible
        ? createElement(
            "div",
            { "aria-label": accessibilityLabel, "data-one": "", "data-testid": testID },
            children
          )
        : pass({ children }),
    Pressable: ({
      children,
      accessible = true,
      accessibilityLabel,
      testID,
      onPress,
    }: {
      children?: React.ReactNode;
      accessible?: boolean;
      accessibilityLabel?: string;
      testID?: string;
      onPress?: () => void;
    }) =>
      createElement(
        "button",
        {
          "aria-label": accessibilityLabel,
          "data-one": accessible ? "" : undefined,
          "data-testid": testID,
          onClick: onPress,
        },
        children
      ),
  };
});
vi.mock("heroui-native", async () => {
  const { createElement } = await import("react");
  const Button = ({
    children,
    testID,
    onPress,
  }: {
    children?: React.ReactNode;
    testID?: string;
    onPress?: () => void;
  }) => createElement("button", { "data-testid": testID, onClick: onPress }, children);
  const pass = ({ children }: { children?: React.ReactNode }) => children ?? null;
  const SearchField = Object.assign(pass, {
    Group: pass,
    SearchIcon: pass,
    Input: pass,
    ClearButton: pass,
  });

  return {
    Button: Object.assign(Button, { Label: pass }),
    SearchField,
    Skeleton: pass,
    useThemeColor: () => ["#000"],
  };
});
vi.mock("@/components/servings-popover", async () => {
  const { createElement } = await import("react");

  return {
    ServingsPopover: ({ onChange }: { onChange: (servings: number) => void }) =>
      createElement("span", {
        "data-testid": "six-servings",
        onClick: (event: { stopPropagation: () => void }) => {
          event.stopPropagation();
          onChange(6);
        },
      }),
  };
});
vi.mock("../hooks/use-planned-toast", () => ({ usePlannedToast: () => vi.fn() }));
vi.mock("@expo/ui/swift-ui", async () => {
  const { createElement } = await import("react");

  return {
    Host: ({ children }: { children?: React.ReactNode }) => children,
    Image: () => null,
    Button: ({ children, onPress }: { children?: React.ReactNode; onPress?: () => void }) =>
      createElement("span", { onClick: onPress }, children),
    DatePicker: ({ onDateChange }: { onDateChange: (date: Date) => void }) => {
      held.pickDate = onDateChange;

      return null;
    },
  };
});
vi.mock("@expo/ui/swift-ui/modifiers", () => ({
  accessibilityIdentifier: vi.fn(),
  accessibilityLabel: vi.fn(),
  buttonBorderShape: vi.fn(),
  buttonStyle: vi.fn(),
  frame: vi.fn(),
  tint: vi.fn(),
}));
vi.mock("@/components/segmented", async () => {
  const { segmentedMock } = await import("../../../../__tests__/mocks/plan-sheet");

  return segmentedMock;
});
vi.mock("@/components/pressable-scale", () => ({ PressableScale: () => null }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => null }));
vi.mock("@/components/card-photo", () => ({ CardPhoto: () => null }));
vi.mock("@/components/icon-button", async () => {
  const { createElement } = await import("react");

  // A press target of its own: stopping the bubble stands in for RN, where it takes the tap.
  return {
    IconButton: ({ label, onPress }: { label: string; onPress: () => void }) =>
      createElement("span", {
        "aria-label": label,
        "data-testid": "plan-recipe-plus",
        onClick: (event: { stopPropagation: () => void }) => {
          event.stopPropagation();
          onPress();
        },
      }),
  };
});
vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({ testID }: { testID: string }) => <i data-testid={testID} />,
}));
vi.mock("@/components/day-card", () => ({ formatDay: () => "day" }));
vi.mock("@/components/sheet-search-field", async () => {
  const { createElement } = await import("react");

  return {
    SheetSearchField: ({
      value,
      onChange,
      onFocus,
      onBlur,
    }: {
      value: string;
      onChange: (value: string) => void;
      onFocus: () => void;
      onBlur: () => void;
    }) =>
      createElement("input", {
        "data-testid": "plan-recipe-search",
        value,
        onBlur,
        onFocus,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      }),
  };
});
vi.mock("@/components/completion-bar", async () => {
  const { createElement } = await import("react");

  return {
    CompletionBar: ({
      focused,
      completions,
      onFill,
    }: {
      focused: boolean;
      completions: { text: string; fill: string }[];
      onFill: (fill: string) => void;
    }) =>
      focused
        ? completions.map((completion) =>
            createElement(
              "button",
              {
                key: completion.fill,
                "data-testid": `fill-${completion.fill}`,
                onClick: () => onFill(completion.fill),
              },
              completion.text
            )
          )
        : null,
  };
});
vi.mock("@/components/sheet", async () => {
  const { createElement } = await import("react");

  return {
    Sheet: ({ children }: { children?: React.ReactNode }) => createElement("div", null, children),
    SheetStrip: ({ children }: { children?: React.ReactNode }) =>
      createElement("div", { "data-testid": "strip" }, children),
    SheetList: ({
      ListHeaderComponent,
      data,
      renderItem,
    }: {
      ListHeaderComponent: React.ReactNode;
      data: { id: string }[];
      renderItem: (info: { item: { id: string }; index: number }) => React.ReactNode;
    }) =>
      createElement(
        "div",
        null,
        ListHeaderComponent,
        data.map((item, index) =>
          createElement("div", { key: item.id }, renderItem({ item, index }))
        )
      ),
  };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: Record<string, string>) =>
      [id, ...Object.values(values ?? {})].join(" "),
    formatDate: () => "d",
  }),
}));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => held.params }));
vi.mock("@norish/shared-react/reader", () => ({ useToday: () => held.today }));
vi.mock("@norish/shared-react/recipes", () => ({
  useRandomRecipe: () => ({ getRandomRecipe: vi.fn() }),
  useRecipeListSubscription: vi.fn(),
  useRecipesQuery: () => ({
    recipes: held.recipes,
    isLoading: false,
    isPlaceholderData: false,
    error: null,
    loadMore: vi.fn(),
  }),
}));
vi.mock("@norish/shared-react/calendar", () => ({
  useSlotPlanning: ({ date }: { date: Date }) => ({
    isRandomLoading: false,
    planRecipe: held.planRecipe,
    planNote: vi.fn(),
    planRandom: () => held.planned.push(date),
  }),
}));
vi.mock("../hooks/use-plan-exit", () => ({ usePlanExit: () => vi.fn() }));

const { PlanRecipeScreen } = await import("../screens/plan-recipe-screen");

describe("PlanRecipeScreen", () => {
  beforeEach(() => {
    held.params = {};
    held.planned = [];
    held.recipes = [{ id: "r1", name: "Soup", image: null }];
    held.planRecipe.mockClear();
    held.today = "2026-11-15";
  });

  it.each([
    ["six weeks out", new Date(2026, 11, 27, 9, 30), new Date(2026, 11, 27)],
    ["a past day", new Date(2026, 9, 2), new Date(2026, 9, 2)],
  ])("plans on any day the date chip picks: %s", (_, picked, day) => {
    render(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-day-1"));
    act(() => held.pickDate(picked));
    fireEvent.click(screen.getByTestId("plan-recipe-random"));

    expect(held.planned.at(-1)).toEqual(day);
  });

  it("plans on a strip day", () => {
    render(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-day-1"));
    fireEvent.click(screen.getByTestId("plan-recipe-random"));
    expect(held.planned.at(-1)).toEqual(new Date(2026, 10, 16));
  });

  it("falls back to today when the picked strip day leaves the strip at midnight", () => {
    const { rerender } = render(<PlanRecipeScreen />);

    fireEvent.click(screen.getByTestId("plan-recipe-day-0"));
    held.today = "2026-11-16";
    rerender(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-random"));

    expect(held.planned.at(-1)).toEqual(new Date(2026, 10, 16));
  });

  it("keeps a day the date chip picked past midnight", () => {
    const { rerender } = render(<PlanRecipeScreen />);

    act(() => held.pickDate(new Date(2026, 10, 15)));
    held.today = "2026-11-16";
    rerender(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-random"));

    expect(held.planned.at(-1)).toEqual(new Date(2026, 10, 15));
  });

  it("drops the strip when opened on one day", () => {
    held.params = { date: "2026-11-20" };
    render(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-random"));

    expect(screen.queryByTestId("strip")).toBeNull();
    expect(held.planned.at(-1)).toEqual(new Date(2026, 10, 20));
  });

  it("plans the recipe once for a tap on its row or its plus", () => {
    render(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("plan-recipe-plus"));

    expect(held.planRecipe).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("plan-recipe-r1"));

    expect(held.planRecipe).toHaveBeenCalledTimes(2);
  });

  it("lets VoiceOver reach the row, its servings and its plus, each named", () => {
    render(<PlanRecipeScreen />);
    const row = screen.getByTestId("plan-recipe-r1");
    const plus = screen.getByTestId("plan-recipe-plus");

    expect(row.getAttribute("aria-label")).toBe("calendar.panel.planOnDay Soup day");
    expect(plus.getAttribute("aria-label")).toBe("groceries.usuals.add Soup");
    // Inside an accessible element, neither is reached.
    expect(plus.closest("[data-one]")).toBeNull();
    expect(screen.getByTestId("six-servings").closest("[data-one]")).toBeNull();
  });

  it("plans at the servings picked on the row", () => {
    render(<PlanRecipeScreen />);
    fireEvent.click(screen.getByTestId("six-servings"));
    fireEvent.click(screen.getByTestId("plan-recipe-plus"));

    expect(held.planRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ id: "r1" }),
      expect.anything(),
      6
    );
  });

  it("offers the found titles as Completions while the search is focused, and fills one", () => {
    held.recipes = [{ id: "r1", name: "Soup of the day", image: null }];
    render(<PlanRecipeScreen />);
    const search = screen.getByTestId<HTMLInputElement>("plan-recipe-search");

    fireEvent.change(search, { target: { value: "so" } });
    expect(screen.queryByTestId("fill-soup of the day")).toBeNull();

    fireEvent.focus(search);
    fireEvent.click(screen.getByTestId("fill-soup of the day"));
    expect(search.value).toBe("soup of the day");
  });

  it("offers no random recipe, but the empty state, when the household has no recipes", () => {
    held.recipes = [];
    render(<PlanRecipeScreen />);

    expect(screen.queryByTestId("plan-recipe-random")).toBeNull();
    expect(screen.getByTestId("plan-recipe-empty")).toBeTruthy();
  });

  it("offers the random recipe once there are recipes", () => {
    render(<PlanRecipeScreen />);

    expect(screen.getByTestId("plan-recipe-random")).toBeTruthy();
    expect(screen.queryByTestId("plan-recipe-empty")).toBeNull();
  });
});
