// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";
import { useGroceryEdit } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import type { ListActions } from "../components/groceries-list";
import type { ListRow } from "../utils/list-rows";
import { useTabScroll } from "../../../../__tests__/mocks/use-tab-scroll";

/** Each procedure the list's actions send, by path. */
const sent = vi.hoisted(() => vi.fn((_path: string, _input: unknown) => new Promise(() => {})));
const view = vi.hoisted(() => ({ mode: "store" }));
// The gear menu's settings, as the list hands them over.
const gear = vi.hoisted(() => ({ onClear: () => {} }));

vi.mock("@norish/shared-react/trpc", () => {
  const procedure = (path: string) => ({
    queryKey: () => [path],
    queryOptions: () => ({ queryKey: [path], queryFn: () => new Promise(() => {}) }),
    mutationOptions: (options?: object) => ({
      ...options,
      mutationFn: (input: unknown) => sent(path, input),
    }),
  });
  const router = (name: string) =>
    new Proxy({}, { get: (_, key) => procedure(`${name}.${String(key)}`) });
  const trpc = {
    groceries: router("groceries"),
    stores: router("stores"),
    config: router("config"),
  };

  return { useTRPC: () => trpc };
});
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: (key: string) => [key === "groceryViewMode" ? view.mode : false, vi.fn()],
}));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    Text: ({ children }: { children: ReactNode }) => createElement("span", null, children),
    View: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  };
});
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
// The confirm sheet, accepted at once.
vi.mock("@/hooks/use-confirm", () => ({
  useConfirm: () => (options: { onConfirm: () => void }) => options.onConfirm(),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/tab-root-header", () => ({
  TabRootHeader: () => null,
}));
vi.mock("../components/list-settings-item", () => ({
  listSettingsItem: (_intl: unknown, settings: { onClear: () => void }) => {
    gear.onClear = settings.onClear;

    return settings;
  },
}));
vi.mock("../components/list-switch", () => ({ ListSwitchSpace: () => null }));
vi.mock("../components/groceries-states", () => ({
  GroceriesEmpty: () => null,
  GroceriesSkeleton: () => null,
}));
// Each section heading's menu, wired as the list wires it.
vi.mock("../components/groceries-list", () => ({
  GroceriesList: ({ rows, actions }: { rows: ListRow[]; actions: ListActions }) =>
    rows.map((row) => {
      if (row.kind !== "heading") return null;
      const heading = row.value;

      if (heading.type === "recipe") {
        return (
          <button key={row.key} onClick={() => actions.clear(heading.name, heading.ids)}>
            clear {heading.name}
          </button>
        );
      }
      if (heading.type !== "store") return null;
      const storeId = heading.store?.id ?? null;

      return (
        <div key={row.key}>
          <button onClick={() => actions.clearDone(storeId)}>delete done {storeId}</button>
          <button onClick={() => actions.clear(heading.store?.name ?? "", heading.ids)}>
            clear {storeId}
          </button>
        </div>
      );
    }),
}));

const { GroceryListSection } = await import("../components/grocery-list-section");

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
const STORES = [{ id: "s1", name: "Markt", sortOrder: 0, version: 1, color: null, icon: null }];
const state = {
  doneOpen: new Set<string>(),
  setDoneOpen: vi.fn(),
  collapsed: new Set<string>(),
  setCollapsed: vi.fn(),
  openGroups: new Set<string>(),
  setOpenGroups: vi.fn(),
};
const scroll = useTabScroll();

function wrapper() {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(["groceries.list"], LIST);
  queryClient.setQueryData(["stores.list"], STORES);
  queryClient.setQueryData(["stores.aisleLinks"], []);

  return createTestWrapper(queryClient);
}
const renderList = () =>
  render(<GroceryListSection scroll={scroll} state={state} />, { wrapper: wrapper() });
const click = (name: string) => fireEvent.click(screen.getByText(name));
const sentWith = (path: string, input: unknown) =>
  vi.waitFor(() => expect(sent).toHaveBeenCalledWith(path, input));

describe("the grocery list's bulk actions", () => {
  beforeEach(() => {
    sent.mockClear();
    view.mode = "store";
  });

  it("Delete done clears the Store's done rows, naming the Store for the server to check", async () => {
    renderList();
    click("delete done s1");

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
    click("clear s1");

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
    click("clear Pasta");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g2", version: 3 },
        { id: "g3", version: 4 },
      ],
    });
  });

  it("Clear list clears every row", async () => {
    renderList();
    act(() => gear.onClear());

    await sentWith("groceries.clear", {
      groceries: LIST.groceries.map(({ id, version }) => ({ id, version })),
    });
  });

  it("deleting one grocery deletes it", async () => {
    const { result } = renderHook(() => useGroceryEdit(LIST.groceries[0]!, null), {
      wrapper: wrapper(),
    });

    act(() => result.current.remove());

    await sentWith("groceries.delete", { groceries: [{ id: "g1", version: 2 }] });
    expect(sent).not.toHaveBeenCalledWith("groceries.clear", expect.anything());
  });
});
