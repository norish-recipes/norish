import type { ReactNode } from "react";
import { GroceriesListActions } from "@/features/groceries/components/header/list-actions";
import { GroceriesListScreen } from "@/features/groceries/groceries-list-screen";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useGroceriesUiStore } from "@norish/shared-react/groceries";
import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import "@testing-library/jest-dom";

/** Each procedure the list's actions send, by path. */
const sent = vi.hoisted(() => vi.fn((_path: string, _input: unknown) => new Promise(() => {})));
const view = vi.hoisted(() => ({ mode: "store" }));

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
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));

beforeAll(() => {
  // React Aria scrolls the focused item into view when a menu opens; jsdom has no scrollTo.
  Element.prototype.scrollTo ??= () => {};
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
  recipeIngredientId: id === "g2" || id === "g3" ? `ri-${id}` : null,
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
  recipeMap: {
    "ri-g2": { recipeId: "r1", recipeName: "Pasta" },
    "ri-g3": { recipeId: "r1", recipeName: "Pasta" },
  },
};
const STORE = {
  id: "s1",
  name: "Markt",
  color: "primary",
  icon: "ShoppingBagIcon",
  sortOrder: 0,
  version: 1,
  householdId: "h1",
  userId: "u1",
  aisles: [],
};

function renderWithList(ui: ReactNode) {
  const queryClient = createTestQueryClient();

  queryClient.setQueryData(["groceries.list"], LIST);
  queryClient.setQueryData(["stores.list"], [STORE]);
  queryClient.setQueryData(["stores.aisleLinks"], []);
  render(ui, { wrapper: createTestWrapper(queryClient) });
}

/** Opens the kebab in the section headed `name` and presses `item` in it. */
async function pressInSection(name: string, item: string) {
  let section = screen.getByText(name).parentElement;

  while (section && !section.querySelector("[aria-haspopup]")) section = section.parentElement;
  await userEvent.click(section!.querySelector<HTMLElement>("[aria-haspopup]")!);
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}
const confirm = async () => userEvent.click(await screen.findByRole("button", { name: "confirm" }));
const sentWith = (path: string, input: unknown) =>
  vi.waitFor(() => expect(sent).toHaveBeenCalledWith(path, input));

describe("the grocery list's bulk actions", () => {
  beforeEach(() => {
    sent.mockClear();
    view.mode = "store";
    useGroceriesUiStore.getState().reset();
  });

  it("Delete done clears the Store's done rows, naming the Store for the server to check", async () => {
    renderWithList(<GroceriesListScreen />);
    await pressInSection("Markt", "deleteDone");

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
    await pressInSection("Markt", "clearAll");
    await confirm();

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
    await pressInSection("Pasta", "clearAll");
    await confirm();

    await sentWith("groceries.clear", {
      groceries: [
        { id: "g2", version: 3 },
        { id: "g3", version: 4 },
      ],
    });
  });

  it("Clear list clears every row", async () => {
    renderWithList(<GroceriesListActions />);
    await userEvent.click(screen.getByRole("button", { name: "viewMode" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "clearList" }));
    await confirm();

    await sentWith("groceries.clear", {
      groceries: LIST.groceries.map(({ id, version }) => ({ id, version })),
    });
  });

  it("deleting one grocery from its edit panel deletes it", async () => {
    renderWithList(<GroceriesListScreen />);
    await userEvent.click(screen.getByText("g2"));
    await userEvent.click(await screen.findByRole("button", { name: "delete" }));

    await sentWith("groceries.delete", { groceries: [{ id: "g2", version: 3 }] });
    expect(sent).not.toHaveBeenCalledWith("groceries.clear", expect.anything());
  });
});
