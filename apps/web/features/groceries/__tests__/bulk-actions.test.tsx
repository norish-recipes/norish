import type { ReactNode } from "react";
import { GroceriesListActions } from "@/features/groceries/components/header/list-actions";
import { GroceriesListScreen } from "@/features/groceries/groceries-list-screen";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import "@testing-library/jest-dom";

/** Each procedure the list's actions send, by path. */
const sent = vi.hoisted(() => vi.fn((_path: string, _input: unknown) => new Promise(() => {})));
const view = vi.hoisted(() => ({ mode: "store" }));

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
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

// The section menus hand these handlers their Store, or a recipe's rows.
vi.mock("@/features/groceries/components/list/grocery-list", () => ({
  GroceryList: (props: {
    onClearDoneInStore: (storeId: string | null) => void;
    onClearAllInStore: (storeId: string | null, name: string) => void;
    onDelete: (id: string) => void;
  }) => (
    <>
      <button onClick={() => props.onClearDoneInStore("s1")}>delete done</button>
      <button onClick={() => props.onClearAllInStore("s1", "Markt")}>clear store</button>
      <button onClick={() => props.onDelete("g1")}>delete one</button>
    </>
  ),
}));
vi.mock("@/features/groceries/components/list/grocery-list-by-recipe", () => ({
  GroceryListByRecipe: (props: { onClearRecipe: (ids: string[], name: string) => void }) => (
    <button onClick={() => props.onClearRecipe(["g2", "g3"], "Pasta")}>clear recipe</button>
  ),
}));
vi.mock("@/features/groceries/components/list/clear-groceries-modal", () => ({
  ClearGroceriesModal: (props: { isOpen: boolean; onConfirm: () => void }) =>
    props.isOpen ? <button onClick={props.onConfirm}>confirm</button> : null,
}));
vi.mock("@/features/groceries/components/panels/add-grocery-panel", () => ({
  default: () => null,
}));
vi.mock("@/features/groceries/components/panels/edit-grocery-panel", () => ({
  default: () => null,
}));
vi.mock("@/features/groceries/components/stores/store-manager-panel", () => ({
  StoreManagerPanel: () => null,
}));
vi.mock("@/components/shared/ui-switch", () => ({ default: () => null }));
vi.mock("@heroui/react", () => {
  const Passthrough = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const Item = ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  );
  const Dropdown = Object.assign(Passthrough, {
    Popover: Passthrough,
    Menu: Passthrough,
    Section: Passthrough,
    Item,
  });

  return { Button: Item, Dropdown, Header: Passthrough, Label: Passthrough, Separator: () => null };
});

const grocery = (id: string, version: number, storeId: string | null, isDone = false) => ({
  id,
  version,
  storeId,
  isDone,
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
});
const LIST = {
  groceries: [
    grocery("g1", 2, "s1", true),
    grocery("g2", 3, "s1"),
    grocery("g3", 4, null),
    grocery("g4", 5, "s1", true),
  ],
  recurringGroceries: [],
  recipeMap: {},
};

function renderWithList(ui: ReactNode) {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(["groceries.list"], LIST);
  queryClient.setQueryData(["stores.list"], []);
  queryClient.setQueryData(["stores.aisleLinks"], []);
  render(ui, { wrapper: createTestWrapper(queryClient) });
}
const click = (name: string) => fireEvent.click(screen.getByText(name));
const sentWith = (path: string, input: unknown) =>
  vi.waitFor(() => expect(sent).toHaveBeenCalledWith(path, input));

describe("the grocery list's bulk actions", () => {
  beforeEach(() => {
    sent.mockClear();
    view.mode = "store";
  });

  it("Delete done clears the Store's done rows, naming the Store for the server to check", async () => {
    renderWithList(<GroceriesListScreen />);
    click("delete done");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g1", version: 2 },
        { id: "g4", version: 5 },
      ],
      done: { storeId: "s1" },
    });
  });

  it("Clear all on a Store section clears every row in that Store", async () => {
    renderWithList(<GroceriesListScreen />);
    click("clear store");
    click("confirm");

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
    renderWithList(<GroceriesListScreen />);
    click("clear recipe");
    click("confirm");

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g2", version: 3 },
        { id: "g3", version: 4 },
      ],
    });
  });

  it("Clear list clears every row", async () => {
    renderWithList(<GroceriesListActions />);
    click("clearList");
    click("confirm");

    await sentWith("groceries.clear", {
      groceries: LIST.groceries.map(({ id, version }) => ({ id, version })),
    });
  });

  it("deleting one grocery deletes it", async () => {
    renderWithList(<GroceriesListScreen />);
    click("delete one");

    await sentWith("groceries.delete", { groceries: [{ id: "g1", version: 2 }] });
    expect(sent).not.toHaveBeenCalledWith("groceries.clear", expect.anything());
  });
});
