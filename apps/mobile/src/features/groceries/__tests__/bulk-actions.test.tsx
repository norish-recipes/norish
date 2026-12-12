// @vitest-environment jsdom
import type { HeaderItem, MenuItem } from "@/lib/header-item";
import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import type { ListRow } from "../utils/list-rows";
import { useTabScroll } from "../../../../__tests__/mocks/use-tab-scroll";

/** Each procedure the list's actions send, by path. */
const sent = vi.hoisted(() => vi.fn((_path: string, _input: unknown) => new Promise(() => {})));
const view = vi.hoisted(() => ({ mode: "store" }));

vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock("@norish/shared-react/trpc", () => {
  const procedure = (path: string) => ({
    queryKey: () => [path],
    mutationKey: () => [path],
    queryFilter: () => ({ queryKey: [path] }),
    pathFilter: () => ({ queryKey: [path] }),
    queryOptions: () => ({ queryKey: [path], queryFn: () => new Promise(() => {}) }),
    mutationOptions: (options?: object) => ({
      ...options,
      mutationFn: (input: unknown) => sent(path, input),
    }),
  });
  const router = (name: string) =>
    new Proxy({}, { get: (_, key) => procedure(`${name}.${String(key)}`) });
  const trpc = new Proxy({}, { get: (_, key) => router(String(key)) });

  return { useTRPC: () => trpc };
});
vi.mock("@norish/shared-react/reader", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDevicePreference: (key: string) => [key === "groceryViewMode" ? view.mode : false, vi.fn()],
}));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const tag =
    (name: string) =>
    ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) =>
      createElement(name, { onClick: onPress }, children);

  // The native alert, answered with its destructive button.
  const Alert = {
    alert: (_t: string, _m: string, buttons: { style?: string; onPress?: () => void }[]) =>
      buttons.find((button) => button.style === "destructive")?.onPress?.(),
  };

  return { View: tag("div"), Text: tag("span"), Pressable: tag("button"), Alert };
});
// The iOS menu is a native view: its entries are drawn here as buttons inside the named menu.
vi.mock("expo", async () => {
  const { createElement } = await import("react");

  return {
    requireNativeView:
      () =>
      ({
        identifier,
        items,
        onSelect,
      }: {
        identifier: string;
        items: { id: string; title: string }[];
        onSelect: (event: { nativeEvent: { id: string } }) => void;
      }) =>
        createElement(
          "div",
          { "data-testid": identifier },
          items.map((item) =>
            createElement(
              "button",
              { key: item.id, onClick: () => onSelect({ nativeEvent: { id: item.id } }) },
              item.title
            )
          )
        ),
  };
});
// The list virtualises and drags natively; here it draws every heading and row in order.
vi.mock("@/components/drag-list/drag-list", async () => {
  const { createElement, Fragment } = await import("react");

  return {
    useIsLifted: () => false,
    useIsCarried: () => false,
    useDragCard: () => undefined,
    DragList: ({
      rows,
      renderHeading,
      renderItem,
    }: {
      rows: ListRow[];
      renderHeading: (heading: unknown, index: number) => ReactNode;
      renderItem: (item: unknown) => ReactNode;
    }) =>
      rows.map((row, index) =>
        createElement(
          Fragment,
          { key: row.key },
          row.kind === "heading" ? renderHeading(row.value, index) : renderItem(row.value)
        )
      ),
  };
});
// The bar's items go to the native navigation bar; here its menu actions are buttons.
vi.mock("@/components/tab-root-header", async () => {
  const { createElement } = await import("react");
  const actions = (items: MenuItem[]): MenuItem[] =>
    items.flatMap((item) => (item.type === "submenu" ? actions(item.items) : [item]));

  return {
    TabRootHeader: ({ items = [] }: { items?: HeaderItem[] }) =>
      items.flatMap((item) =>
        item.type === "menu"
          ? actions(item.menu.items).map((action) =>
              createElement(
                "button",
                { key: action.label, onClick: () => action.type === "action" && action.onPress() },
                action.label
              )
            )
          : []
      ),
  };
});
// The sheet's header is the native bar; here its secondary actions are buttons.
vi.mock("../components/grocery-sheet", async () => {
  const { createElement } = await import("react");

  return {
    GrocerySheet: ({
      actions,
    }: {
      actions: { secondary?: { label: string; onPress: () => void }[] };
    }) =>
      (actions.secondary ?? []).map((action) =>
        createElement("button", { key: action.label, onClick: action.onPress }, action.label)
      ),
  };
});
vi.mock("@/components/sheet", () => ({ Sheet: () => null, SheetBody: () => null }));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: () => {} }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock(
  "@/components/tab-list-marker",
  () => import("../../../../__tests__/mocks/tab-list-marker")
);
vi.mock("heroui-native", () => ({ useThemeColor: () => ["grey"], Skeleton: () => null }));
vi.mock("uniwind", () => ({ useCSSVariable: () => "grey" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({ id: "g2" }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("../components/list-switch", () => ({ ListSwitchSpace: () => null }));
vi.mock("../components/groceries-states", () => ({
  GroceriesEmpty: () => null,
  GroceriesSkeleton: () => null,
}));
// The item rows are not the actions under test.
vi.mock("../components/grocery-row", () => ({ GroceryRow: () => null }));
vi.mock("../components/group-row", () => ({ GroupRow: () => null }));

const { GroceryListSection } = await import("../components/grocery-list-section");
const { EditGroceryScreen } = await import("../screens/edit-grocery-screen");

const grocery = (
  id: string,
  version: number,
  storeId: string | null,
  extra: Partial<GroceryDto> = {}
) => ({
  id,
  version,
  storeId,
  isDone: false,
  name: id,
  householdId: "h1",
  userId: "u1",
  unit: null,
  amount: 1,
  sortOrder: 0,
  recipeIngredientId: null,
  recurringGroceryId: null,
  ingredientId: null,
  ingredientAliasId: null,
  ...extra,
});
const LIST = {
  groceries: [
    grocery("g1", 2, "s1", { isDone: true }),
    grocery("g2", 3, "s1", { recipeIngredientId: "ri1" }),
    grocery("g3", 4, null, { recipeIngredientId: "ri2" }),
    grocery("g4", 5, "s1", { isDone: true }),
  ],
  recurringGroceries: [],
  recipeMap: {
    ri1: { recipeId: "r1", recipeName: "Pasta" },
    ri2: { recipeId: "r1", recipeName: "Pasta" },
  },
};
const STORES = [
  { id: "s1", name: "Markt", sortOrder: 0, version: 1, color: null, icon: null, aisles: [] },
];
const state = {
  doneOpen: new Set<string>(),
  setDoneOpen: vi.fn(),
  collapsed: new Set<string>(),
  setCollapsed: vi.fn(),
  openGroups: new Set<string>(),
  setOpenGroups: vi.fn(),
  placement: new Map(),
  setPlacement: vi.fn(),
};
const scroll = useTabScroll();

function renderWithList(ui: ReactNode) {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(["groceries.list"], LIST);
  queryClient.setQueryData(["stores.list"], STORES);
  queryClient.setQueryData(["stores.aisleLinks"], []);
  render(ui, { wrapper: createTestWrapper(queryClient) });
}
const renderList = () => renderWithList(<GroceryListSection scroll={scroll} state={state} />);
/** Picks `item` in the section menu named `menu`. */
const pick = (menu: string, item: string) =>
  fireEvent.click(within(screen.getByTestId(menu)).getByText(item));
const sentWith = (path: string, input: unknown) =>
  vi.waitFor(() => expect(sent).toHaveBeenCalledWith(path, input));

describe("the grocery list's bulk actions", () => {
  beforeEach(() => {
    sent.mockClear();
    view.mode = "store";
  });

  it("Delete done clears the Store's done rows, naming the Store for the server to check", async () => {
    renderList();
    pick("store-actions-s1", "groceries.store.deleteDone");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g1", version: 2 },
        { id: "g4", version: 5 },
      ],
      done: { storeId: "s1" },
    });
  });

  it("Clear all on a Store section clears every row in that Store", async () => {
    renderList();
    pick("store-actions-s1", "groceries.store.clearAll");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g1", version: 2 },
        { id: "g2", version: 3 },
        { id: "g4", version: 5 },
      ],
    });
  });

  it("Clear all on a recipe section clears that recipe's rows", async () => {
    view.mode = "recipe";
    renderList();
    pick("recipe-actions-r1", "groceries.store.clearAll");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g2", version: 3 },
        { id: "g3", version: 4 },
      ],
    });
  });

  it("Clear list clears every row", async () => {
    renderList();
    fireEvent.click(screen.getByText("groceries.page.clearList"));

    await sentWith("groceries.clear", {
      groceries: LIST.groceries.map(({ id, version }) => ({ id, version })),
    });
  });

  it("deleting one grocery from its edit sheet deletes it", async () => {
    renderWithList(<EditGroceryScreen />);
    fireEvent.click(await screen.findByText("common.actions.delete"));

    await sentWith("groceries.delete", { groceries: [{ id: "g2", version: 3 }] });
    expect(sent).not.toHaveBeenCalledWith("groceries.clear", expect.anything());
  });
});
