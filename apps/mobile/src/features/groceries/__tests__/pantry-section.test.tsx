// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTabScroll } from "../../../../__tests__/mocks/use-tab-scroll";

const pantry = vi.hoisted(() => ({
  items: [] as { id: string; ingredientId: string; name: string; localeNames: object }[],
  isRead: true,
  isUnavailable: false,
  window: [402, 874, 0] as [number, number, number],
}));

vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => undefined }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const box = ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
    createElement("div", { "data-testid": testID }, children);

  return {
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      createElement("span", { "data-testid": testID }, children),
    useWindowDimensions: () => ({ fontScale: 1, width: 402, height: 874 }),
    View: box,
    Pressable: box,
    TextInput: () => null,
    FlatList: ({
      data,
      renderItem,
      ListEmptyComponent,
      ListHeaderComponent,
      style,
    }: {
      data: unknown[];
      renderItem: (info: { item: unknown }) => React.ReactNode;
      ListEmptyComponent: React.ReactNode;
      ListHeaderComponent: React.ReactNode;
      style?: React.CSSProperties;
    }) =>
      createElement(
        "div",
        { "data-testid": "list", style },
        ListHeaderComponent,
        data.length === 0 ? ListEmptyComponent : data.map((item) => renderItem({ item }))
      ),
  };
});
vi.mock(
  "@/components/tab-list-marker",
  () => import("../../../../__tests__/mocks/tab-list-marker")
);
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/lib/haptics", () => ({ successNotification: () => {} }));
vi.mock("@/components/sheet-search-field", () => ({ SheetSearchField: () => null }));
vi.mock("@/components/tab-root-header", () => ({ TabRootHeader: () => null }));
// The list is Reanimated's FlatList, here the plain one above.
vi.mock("react-native-reanimated", async () => {
  const reanimated = await import("../../../../__tests__/mocks/reanimated");

  return {
    ...reanimated,
    default: { ...reanimated.default, FlatList: (await import("react-native")).FlatList },
  };
});
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQueryClient: () => ({}),
}));
vi.mock("heroui-native", () => ({
  Skeleton: () => <i>skeleton</i>,
  useThemeColor: () => ["#000", "#000"],
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => pantry.window)
);
vi.mock("@/components/on-the-list-chip", () => ({ OnTheListChip: () => null }));
vi.mock("@/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("@/components/pill-button", () => ({ PillButton: () => null }));
vi.mock("@/hooks/use-pantry-stock-text", () => ({
  usePantryStockText: () => ({ card: () => ({ stock: "", expiry: null }), spoken: () => "" }),
}));
vi.mock("@/components/card-slice", () => ({
  CardSlice: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../components/list-switch", () => ({ ListSwitchSpace: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: { children: React.ReactNode }) => children,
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
    draft: "",
    setDraft: vi.fn(),
    typed: "",
    canAdd: false,
    keep: vi.fn(),
  }),
  usePutOnTheList: () => ({ put: vi.fn() }),
  usePantryQuery: () => pantry,
  usePantrySuggestions: () => ({ suggestions: [] }),
}));

const { PantrySection } = await import("../components/pantry-section");
const { usePantryScreen } = await import("../hooks/use-pantry-screen");
const scroll = useTabScroll();
// The page holds the Pantry's state and hands it down.
const Pantry = () => <PantrySection pantry={usePantryScreen()} scroll={scroll} />;

describe("the Pantry section's first frame", () => {
  beforeEach(() => {
    pantry.items = [];
    pantry.isRead = true;
    pantry.isUnavailable = false;
    pantry.window = [402, 874, 0];
  });

  it("shows the empty state once the Pantry was read and holds nothing", () => {
    render(<Pantry />);

    expect(screen.queryByTestId("pantry-empty")).not.toBeNull();
  });

  it("keeps the skeleton, never the empty state, until a read has succeeded", () => {
    pantry.isRead = false;
    render(<Pantry />);

    expect(screen.queryAllByText("skeleton").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("pantry-empty")).toBeNull();
  });

  it("says an unreadable Pantry is unreadable, not empty", () => {
    pantry.isRead = false;
    pantry.isUnavailable = true;
    render(<Pantry />);

    expect(screen.queryByTestId("pantry-unavailable")).not.toBeNull();
    expect(screen.queryByTestId("pantry-empty")).toBeNull();
  });

  it("lists the kept foods from the cache in the first frame", () => {
    pantry.items = [{ id: "p1", ingredientId: "i1", name: "Salt", localeNames: {} }];
    render(<Pantry />);

    expect(screen.queryByText("Salt")).not.toBeNull();
  });

  it("reaches to the side bar on an unfolded Duo, so the field ends where the cards do", () => {
    const end = () => screen.getByTestId("list").style.marginRight;
    const { rerender } = render(<Pantry />);

    expect(end()).toBe("0px");
    pantry.window = [951, 678, 84];
    rerender(<Pantry />);
    expect(end()).toBe("-20px");
  });
});
