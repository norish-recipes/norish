/** What Add planned meals shows of a choice: its two views, and its empty, failed, loading and
 * loading states. The choice itself is shared-react's, tested there. */
import type { ReactNode } from "react";
import { useState } from "react";
import AddPlannedMeals from "@/components/Panel/consumers/add-planned-meals";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { FoodRow, MealLine } from "@norish/shared-react/groceries";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
  keyOf,
} from "@norish/shared-react/platform/testing";

import { readAnswers, sentWrites } from "../../helpers/trpc-fake";

const stub = vi.hoisted(() => ({
  planned: {} as Record<string, unknown>,
  foods: [] as Array<{ state: string; foods: unknown[] }>,
  /** Null for the real one. */
  choice: {} as Record<string, unknown> | null,
  setDays: vi.fn(),
}));

vi.mock("@norish/shared-react/calendar", () => ({
  usePlannedMeals: () => {
    const [readyOn, noteReady] = useState<string | null>(null);

    return { readyOn, noteReady, ...stub.planned };
  },
}));
vi.mock("@norish/shared-react/recipes", () => ({ useMealFoods: () => stub.foods }));
vi.mock("@norish/shared-react/trpc", async () =>
  (await import("../../helpers/trpc-fake")).mockTRPC()
);
vi.mock("@norish/shared-react/groceries", async (importActual) => {
  const actual = await importActual<typeof import("@norish/shared-react/groceries")>();

  return {
    ...actual,
    useMealGroceries: (...given: Parameters<typeof actual.useMealGroceries>) =>
      stub.choice ?? actual.useMealGroceries(...given),
  };
});
vi.mock("@norish/shared-react/ingredients", () => ({ useIngredientIcons: () => undefined }));
vi.mock("@norish/shared-react/reader", async (actual) => ({
  ...(await actual<object>()),
  useDevicePreference: () => [7, stub.setDays],
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatAmountUnit: (amount: number | null, unit: string | null, decimals = 1) =>
      [amount && Number(amount.toFixed(decimals)), unit].filter((part) => part !== null).join(" "),
    formatUnitOnly: (unit: string) => unit,
    units: {},
  }),
}));
vi.mock("@/hooks/use-pantry-stock-text", () => ({
  EXPIRY_TONE_CLASS: {},
  usePantryStockText: () => ({ line: () => ({ before: "", expiry: { tone: "none", text: "" } }) }),
}));
vi.mock("@/components/ingredients/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${Object.values(params).join("/")}` : key,
  useLocale: () => "en",
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ children, open }: { children: ReactNode; open: boolean }) =>
    open ? <section>{children}</section> : null;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});

// jsdom has no Web Animations, which HeroUI's sliding tab indicator reads.
Element.prototype.getAnimations ??= () => [];

const meal = (id: string, date = "2026-12-28") => ({
  id,
  date,
  slot: "Dinner",
  name: `Meal ${id}`,
  recipeId: `r-${id}`,
  servings: 4,
});
const line = (mealId: string, name: string, over: Partial<MealLine> = {}) =>
  ({
    id: `${mealId}/${name}`,
    mealId,
    name,
    amount: 1,
    unit: "pound",
    ingredientId: null,
    stock: [],
    food: { ingredientName: name },
    ...over,
  }) as MealLine;

const section = (foods: FoodRow[]) => ({
  foods,
  count: { selected: 1, total: foods.length },
  isAll: false,
  toggleAll: vi.fn(),
});

function show({
  meals = [meal("a"), meal("b", "2026-12-29")],
  lines = [] as MealLine[],
  foods = [] as FoodRow[],
  choice = {} as Record<string, unknown> | null,
  unreadable = [] as string[],
} = {}) {
  stub.planned = {
    today: "2026-12-28",
    meals,
    setServings: vi.fn(),
    saveServings: vi.fn(),
  };
  stub.foods = meals.map(({ id }) => ({
    state: unreadable.includes(id) ? "unreadable" : "ready",
    foods: [],
  }));
  stub.choice = choice && {
    state: "ready",
    retry: vi.fn(),
    pantryUnavailable: false,
    isAdded: () => false,
    linesOf: (id: string) => ({
      toBuy: lines.filter((own) => own.mealId === id && own.stock.length === 0),
      inPantry: lines.filter((own) => own.mealId === id && own.stock.length > 0),
      inPantryCount: { selected: 1, total: 1 },
    }),
    mealStates: new Map(
      meals.filter(({ id }) => !unreadable.includes(id)).map(({ id }) => [id, "all"])
    ),
    mealCount: { selected: 7, total: 8 },
    isEveryMeal: false,
    toggleMeal: vi.fn(),
    toggleMeals: vi.fn(),
    toBuy: section(foods),
    inPantry: section([]),
    isTicked: () => true,
    toggleLines: vi.fn(),
    edit: vi.fn(),
    editAmount: vi.fn(),
    canKeep: () => true,
    isOnTheList: () => false,
    keep: vi.fn(),
    canAdd: true,
    add: vi.fn(),
    ...choice,
  };
  const translate = (id: string) => id.split(".").at(-1)!;
  const adapter = { ...fakePlatformAdapter("desktop"), toast: { show: vi.fn(), translate } };
  const queryClient = createTestQueryClient();
  const { rerender } = render(<AddPlannedMeals open onOpenChange={() => undefined} />, {
    wrapper: createTestWrapper(queryClient, adapter),
  });

  return {
    queryClient,
    again: () => rerender(<AddPlannedMeals open onOpenChange={() => undefined} />),
  };
}

const add = () => screen.getByRole("button", { name: "add" });
const row = (id: string) =>
  within(screen.getAllByTestId("planned-meal").find((own) => own.dataset.mealId === id)!);

beforeEach(() => vi.clearAllMocks());

describe("AddPlannedMeals", () => {
  it("opens a meal to its lines, what is in the Pantry apart", () => {
    show({
      lines: [
        line("a", "steak"),
        line("a", "oil", { stock: [{ id: "p" }] as MealLine["stock"] }),
        line("b", "soup"),
      ],
    });

    expect(screen.getByText("selectedCount 7/8")).toBeInTheDocument();
    expect(row("a").getByText("today · dinner")).toBeInTheDocument();
    fireEvent.click(row("a").getByRole("button", { name: /^Meal a/ }));
    expect(row("a").getByText("steak")).toBeInTheDocument();
    expect(within(screen.getByTestId("meal-pantry-section")).getByText("oil")).toBeInTheDocument();
    expect(screen.queryByText("soup")).not.toBeInTheDocument();
  });

  it("changes an amount for one meal of a food several use", () => {
    const own = [line("a", "chicken"), line("b", "chicken")];

    show({
      foods: [
        {
          ...own[0]!,
          id: "chicken",
          amount: 1.25,
          decimals: 2,
          lines: own,
          mealIds: ["a", "b"],
          ticked: "all",
        } as FoodRow,
      ],
    });
    fireEvent.click(screen.getByRole("tab", { name: "byGroceries" }));

    const food = within(screen.getByTestId("planned-food"));

    expect(food.getByText("1.25 pound")).toBeInTheDocument();
    expect(food.getByText("Meal a")).toBeInTheDocument();
    expect(food.getByText("+1")).toBeInTheDocument();
    fireEvent.click(food.getByText("chicken"));
    const amount = food.getByRole("textbox", { name: /Meal b/ });

    // Left as it was, it stays the recipe's own line.
    fireEvent.focus(amount);
    fireEvent.blur(amount);
    expect(stub.choice!.editAmount).not.toHaveBeenCalled();
    fireEvent.change(amount, { target: { value: "3 pound" } });
    fireEvent.blur(amount);
    expect(stub.choice!.editAmount).toHaveBeenCalledExactlyOnceWith(own[1]!.id, "3 pound");
  });

  it("makes no edit of a line left as it opened, whatever it says by then", () => {
    const own = [line("a", "chicken"), line("b", "chicken")];
    const doubled = own.map((was) => ({ ...was, amount: 2 }));
    const { again } = show({ lines: own });

    fireEvent.click(row("a").getByRole("button", { name: /^Meal a/ }));
    fireEvent.click(row("a").getByText("chicken"));
    stub.choice = {
      ...stub.choice,
      linesOf: () => ({ toBuy: [doubled[0]], inPantry: [], inPantryCount: null }),
    };
    again();
    fireEvent.blur(row("a").getByRole("textbox"));
    expect(stub.choice!.edit).not.toHaveBeenCalled();
  });

  it("writes an edit in By groceries to the meal it was opened for", async () => {
    const answers = {
      "groceries.list": { groceries: [], recurringGroceries: [], recipeMap: {} },
      "groceries.addedMeals": [],
      "pantry.entries": [],
      "config.units": {},
      "config.ingredientWords": {},
    };
    const chicken = {
      id: "l-chicken",
      lineId: "l-chicken",
      ingredientId: "i-chicken",
      ingredientName: "chicken",
      amount: 1,
      unit: null,
      systemUsed: "metric",
      order: 0,
      alternativeIds: [],
    };

    for (const [path, data] of Object.entries(answers)) readAnswers.set(path, async () => data);
    const { again } = show({ meals: [meal("a")], choice: null });

    stub.foods = [{ state: "ready", foods: [chicken] }];
    again();
    fireEvent.click(await screen.findByRole("tab", { name: "byGroceries" }));
    const shown = within(await screen.findByTestId("planned-food"));

    fireEvent.click(shown.getByText("chicken"));
    fireEvent.change(shown.getByRole("textbox"), { target: { value: "9 chicken" } });
    // The food's first meal is another by the time its field is left.
    stub.planned = { ...stub.planned, meals: [meal("b"), meal("a")] };
    stub.foods = [...stub.foods, ...stub.foods];
    again();
    fireEvent.blur(shown.getByRole("textbox"));
    // The row's own "add", to the Pantry, comes before the panel's.
    fireEvent.click(screen.getAllByRole("button", { name: "add" }).at(-1)!);
    await waitFor(() => expect(sentWrites).toHaveBeenCalledOnce());
    const [path, sent] = sentWrites.mock.calls[0]!;

    expect(path).toBe("groceries.create");
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: 9, plannedMeal: expect.objectContaining({ id: "a" }) }),
        expect.objectContaining({ amount: 1, plannedMeal: expect.objectContaining({ id: "b" }) }),
      ])
    );
  });

  it("leaves a meal whose recipe can't be read out, and says so", () => {
    show({ unreadable: ["b"] });

    expect(row("b").getByText("Tue, Dec 29 · unreadable")).toBeInTheDocument();
    expect(row("b").queryByRole("checkbox")).not.toBeInTheDocument();
    expect(row("b").queryByRole("button")).not.toBeInTheDocument();
  });

  it("marks a meal added before", () => {
    show({ choice: { isAdded: (id: string) => id === "a" } });

    expect(row("a").getByText("addedBefore")).toBeInTheDocument();
    expect(row("b").queryByText("addedBefore")).not.toBeInTheDocument();
  });

  it("shows only the days without a meal planned", () => {
    show({ meals: [], choice: { state: "empty", canAdd: false } });

    expect(screen.getByText("empty")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "dayCount 7" })).toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("reads again what failed, in a panel opened anew", () => {
    show({ meals: [], choice: { state: "failed", canAdd: false } });
    const retry = screen.getByRole("button", { name: "retry" });

    expect(screen.getByText("failed")).toBeInTheDocument();
    expect(add()).toBeDisabled();
    fireEvent.click(retry);
    expect(stub.choice!.retry).toHaveBeenCalledOnce();
    expect(retry).not.toBeInTheDocument();
  });

  it("keeps the panel, and so its choice, on a Retry once it had been ready", () => {
    show({ meals: [], choice: { state: "failed", canAdd: false, wasReady: true } });
    const retry = screen.getByRole("button", { name: "retry" });

    fireEvent.click(retry);
    expect(stub.choice!.retry).toHaveBeenCalledOnce();
    expect(retry).toBeInTheDocument();
  });

  it("counts nothing read or chosen in one household in the next", async () => {
    const answers = {
      "groceries.list": { groceries: [], recurringGroceries: [], recipeMap: {} },
      "groceries.addedMeals": [],
      "pantry.entries": [],
      "config.units": {},
      "config.ingredientWords": {},
    };

    for (const [path, data] of Object.entries(answers)) readAnswers.set(path, async () => data);
    const { queryClient } = show({ meals: [meal("a")], choice: null });
    const inHousehold = (id: string) =>
      act(async () => {
        queryClient.setQueryData(keyOf("households.get"), { household: { id, users: [] } });
        // The client tells its readers a turn later.
        await new Promise((resolve) => setTimeout(resolve));
      });
    const tab = await screen.findByRole("tab", { name: "byGroceries" });

    fireEvent.click(tab);
    // The first household read is no change.
    await inHousehold("h1");
    expect(tab).toHaveAttribute("aria-selected", "true");

    readAnswers.set("groceries.addedMeals", () => Promise.reject(new Error("down")));
    await inHousehold("h2");
    await act(async () => {
      await queryClient.resetQueries({ queryKey: [["groceries", "addedMeals"]] });
    });
    expect(await screen.findByText("failed")).toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("holds the meals' room while they load", () => {
    show({ meals: [], choice: { state: "loading", canAdd: false } });

    expect(screen.getByTestId("planned-meals-loading")).toBeInTheDocument();
    expect(screen.queryByText("empty")).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it("saves servings once their popover closes", () => {
    show();
    fireEvent.click(row("a").getByRole("button", { name: "servings: 4" }));
    fireEvent.click(screen.getByRole("button", { name: "increaseServings" }));
    expect(stub.planned.setServings).toHaveBeenCalledExactlyOnceWith("a", 5);
    expect(stub.planned.saveServings).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(stub.planned.saveServings).toHaveBeenCalledOnce();
  });
});
