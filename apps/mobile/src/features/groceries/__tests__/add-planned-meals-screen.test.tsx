// @vitest-environment jsdom
/** What Add planned meals shows of a choice and does with it: its two views, its states, and what a
 * screen reader reaches. The choice itself is shared-react's, tested there. */
import type { ReactNode, Ref } from "react";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FoodRow, MealLine } from "@norish/shared-react/groceries";
import { fakePlatformAdapter, keyOf } from "@norish/shared-react/platform/testing";

import { fakeServer } from "../../../../__tests__/mocks/fake-server";

type Box = {
  children?: ReactNode;
  testID?: string;
  accessible?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean | "mixed"; expanded?: boolean };
  disabled?: boolean;
  onPress?: () => void;
};
type Modifier = { id?: string; label?: string; disabled?: boolean };

const stub = vi.hoisted(() => ({
  planned: {} as Record<string, unknown>,
  foods: [] as { state: string; foods: unknown[] }[],
  /** Null for the real one. */
  choice: null as Record<string, unknown> | null,
  days: 7,
  setDays: vi.fn(),
  closeSheet: vi.fn(),
}));

vi.mock("react-native", () => {
  const box = ({ children, testID, accessibilityLabel, accessibilityState, onPress }: Box) => (
    <div
      aria-checked={accessibilityState?.checked}
      aria-expanded={accessibilityState?.expanded}
      aria-label={accessibilityLabel}
      data-testid={testID}
      onClick={
        onPress &&
        ((event) => {
          // The innermost press takes the touch.
          event.stopPropagation();
          onPress();
        })
      }
    >
      {children}
    </div>
  );

  return {
    View: box,
    Pressable: ({ disabled, onPress, ...props }: Box) =>
      box({ ...props, onPress: disabled ? undefined : onPress }),
    Text: ({ children, testID }: Box) => <span data-testid={testID}>{children}</span>,
  };
});
vi.mock("@expo/ui/swift-ui", () => {
  const Pass = ({ children }: Box) => <>{children}</>;
  const Popover = ({
    children,
    onIsPresentedChange,
  }: Box & { onIsPresentedChange: (next: boolean) => void }) => (
    <div>
      {children}
      <button type="button" onClick={() => onIsPresentedChange(false)}>
        close popover
      </button>
    </div>
  );

  return {
    Host: Pass,
    HStack: Pass,
    Image: () => null,
    Text: Pass,
    Popover: Object.assign(Popover, { Trigger: Pass, Content: Pass }),
    Button: ({ children, modifiers, onPress }: Box & { modifiers: Modifier[] }) => {
      const { id, label, disabled } = Object.assign({}, ...modifiers) as Modifier;

      return (
        <button
          aria-label={label}
          data-testid={id}
          disabled={disabled}
          type="button"
          onClick={(event) => {
            // As on the phone, where a native control's press never reaches the row around it.
            event.stopPropagation();
            onPress?.();
          }}
        >
          {children}
        </button>
      );
    },
  };
});
vi.mock("@expo/ui/swift-ui/modifiers", () => {
  const plain = () => ({});

  return {
    accessibilityIdentifier: (id: string) => ({ id }),
    accessibilityLabel: (label: string) => ({ label }),
    disabled: (disabled: boolean) => ({ disabled }),
    buttonBorderShape: plain,
    buttonStyle: plain,
    controlSize: plain,
    labelStyle: plain,
    padding: plain,
    tint: plain,
  };
});
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: object) =>
      [id.split(".").at(-1), ...Object.values(values ?? {})].join(" "),
  }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@/lib/after-sheet", () => ({ closeSheet: stub.closeSheet }));
vi.mock("@/components/modal-header", () => import("../../../../__tests__/mocks/modal-header"));
vi.mock("@/components/sheet", async () => {
  const { ModalHeader } = await import("@/components/modal-header");

  return {
    SheetScrollView: ({ children }: Box) => <>{children}</>,
    Sheet: ({ confirm, children }: Box & { confirm: { label: string } }) => (
      <>
        <ModalHeader confirm={confirm} title="" />
        {children}
      </>
    ),
  };
});
vi.mock("@/components/segmented", () => ({
  Segmented: ({
    segments,
    onChange,
  }: {
    segments: { value: string; testID: string }[];
    onChange: (value: string) => void;
  }) =>
    segments.map(({ value, testID }) => (
      <button key={value} data-testid={testID} type="button" onClick={() => onChange(value)} />
    )),
}));
vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({ testID, action }: Box & { action?: Box }) => (
    <div data-testid={testID}>
      {action ? <button data-testid={action.testID} onClick={action.onPress} /> : null}
    </div>
  ),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children, testID }: Box) => <div data-testid={testID}>{children}</div>,
}));
vi.mock("@/components/pill", () => ({
  Pill: ({ children, testID }: Box) => <b data-testid={testID}>{children}</b>,
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/components/amount-name", () => ({
  AmountName: ({ name }: { name: string }) => <i>{name}</i>,
  amountNameLabel: (amount: string, name: string) => `${amount} ${name}`,
}));
vi.mock("@/components/sheet-input", () => ({
  SheetInput: ({
    ref,
    testID,
    value,
    accessibilityLabel,
    onBlur,
    onChangeText,
  }: Box & {
    ref?: Ref<HTMLInputElement>;
    value: string;
    onBlur: () => void;
    onChangeText: (text: string) => void;
  }) => (
    <input
      ref={ref}
      aria-label={accessibilityLabel}
      data-testid={testID}
      value={value}
      onBlur={onBlur}
      onChange={(event) => onChangeText(event.target.value)}
    />
  ),
}));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => undefined }));
vi.mock("@/hooks/use-pantry-stock-text", () => ({
  EXPIRY_TONE_CLASS: {},
  usePantryStockText: () => ({ spoken: (label: string) => label }),
}));
vi.mock("@norish/shared-react/calendar", async (actual) => ({
  ...(await actual<object>()),
  usePlannedMeals: () => {
    const [readyOn, noteReady] = useState<string | null>(null);

    return { readyOn, noteReady, ...stub.planned };
  },
}));
vi.mock("@norish/shared-react/groceries", async (actual) => {
  const real = await actual<typeof import("@norish/shared-react/groceries")>();

  return {
    ...real,
    useMealGroceries: (...args: Parameters<typeof real.useMealGroceries>) =>
      stub.choice ?? real.useMealGroceries(...args),
  };
});
vi.mock("@norish/shared-react/reader", async (actual) => ({
  ...(await actual<object>()),
  useDevicePreference: () => [stub.days, stub.setDays],
}));
vi.mock("@norish/shared-react/recipes", async (actual) => ({
  ...(await actual<object>()),
  useMealFoods: () => stub.foods,
  useUnitFormatter: () => ({
    formatSpacedAmountUnit: (amount: number | null, unit: string | null, decimals = 1) =>
      [amount && Number(amount.toFixed(decimals)), unit].filter((part) => part !== null).join(" "),
    formatUnitOnly: (unit: string) => unit,
  }),
}));

const { AddPlannedMealsScreen } = await import("../screens/add-planned-meals-screen");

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
const sharedFood = (lines: MealLine[]) =>
  ({
    ...lines[0]!,
    id: lines[0]!.name,
    amount: lines.length,
    decimals: lines.length > 1 ? 2 : 1,
    lines,
    mealIds: lines.map(({ mealId }) => mealId),
    ticked: "some",
  }) as FoodRow;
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
  unreadable = [] as string[],
  choice = {},
} = {}) {
  stub.planned = { today: "2026-12-28", meals, setServings: vi.fn(), saveServings: vi.fn() };
  stub.foods = meals.map(({ id }) => ({
    state: unreadable.includes(id) ? "unreadable" : "ready",
    foods: [],
  }));
  stub.choice = {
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
    submitOpenLine: vi.fn(),
    canKeep: () => false,
    isOnTheList: () => false,
    keep: vi.fn(),
    canAdd: true,
    add: vi.fn(),
    ...choice,
  };
  const translate = (id: string) => id.split(".").at(-1)!;
  const adapter = { ...fakePlatformAdapter(), toast: { show: vi.fn(), translate } };
  const { rerender } = render(<AddPlannedMealsScreen />, {
    wrapper: fakeServer({}, adapter).Providers,
  });

  return { again: () => rerender(<AddPlannedMealsScreen />) };
}

const at = (testID: string) => screen.getByTestId(testID);
const press = (testID: string) => fireEvent.click(at(testID));
const isDisabled = (testID: string) => (at(testID) as HTMLButtonElement).disabled;

describe("Add planned meals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stub.days = 7;
  });

  it("says a meal, its servings and whether it was added, each control on its own", () => {
    show({ choice: { isAdded: (id: string) => id === "a" } });

    expect(at("planned-meal-a").getAttribute("aria-label")).toBe(
      "Meal a, today · dinner, servings: 4, addedBefore"
    );
    expect(at("planned-meal-b").getAttribute("aria-label")).toBe(
      "Meal b, Tue, Dec 29 · dinner, servings: 4"
    );
    expect(at("planned-meal-tick-a").getAttribute("aria-label")).toBe("Meal a");
    expect(at("planned-meal-servings-a").getAttribute("aria-label")).toBe("servings: 4");
    expect(at("planned-meal-a").contains(at("planned-meal-tick-a"))).toBe(false);
    expect(at("planned-meal-a").contains(at("planned-meal-servings-a"))).toBe(false);

    press("planned-meal-tick-a");
    expect(stub.choice!.toggleMeal).toHaveBeenCalledExactlyOnceWith("a");
    expect(at("planned-meal-a").getAttribute("aria-expanded")).toBe("false");
  });

  it("opens a meal to its lines, what is in the Pantry apart", () => {
    const oil = line("a", "oil", {
      stock: [{ amount: null, expiryDate: null }] as MealLine["stock"],
    });

    show({ lines: [line("a", "steak"), oil, line("b", "soup")] });
    press("planned-meal-a");

    const pantry = at("planned-meal-pantry-a");

    expect(within(pantry).queryByTestId("planned-line-a/steak")).toBeNull();
    expect(at("planned-line-a/steak")).toBeTruthy();
    expect(screen.queryByTestId("planned-line-b/soup")).toBeNull();
    fireEvent.click(within(pantry).getByTestId("planned-line-a/oil-tick"));
    expect(stub.choice!.toggleLines).toHaveBeenCalledExactlyOnceWith([oil]);
  });

  it("ticks every meal, or unticks them once each has something ticked", () => {
    show();
    expect(at("planned-meals-toggle").textContent).toBe("selectAll");
    press("planned-meals-toggle");
    expect(stub.choice!.toggleMeals).toHaveBeenCalledOnce();
  });

  it("offers Deselect all in either view once all is ticked", () => {
    const toBuy = { ...section([sharedFood([line("a", "leek")])]), isAll: true };

    show({ choice: { isEveryMeal: true, toBuy } });
    expect(at("planned-meals-toggle").textContent).toBe("deselectAll");
    press("planned-meals-byGroceries");
    expect(at("planned-to-buy-toggle").textContent).toBe("deselectAll");
    press("planned-to-buy-toggle");
    expect(toBuy.toggleAll).toHaveBeenCalledOnce();
  });

  it("keeps a line from its own button, or says its food is on the list", () => {
    const [leek, oil] = [line("a", "leek"), line("a", "oil")];

    show({
      lines: [leek, oil],
      choice: {
        canKeep: (own: MealLine) => own === leek,
        isOnTheList: (own: MealLine) => own === oil,
      },
    });
    press("planned-meal-a");
    expect(at("planned-line-a/leek-keep").getAttribute("aria-label")).toBe("add");
    expect(screen.queryByTestId("planned-line-a/oil-keep")).toBeNull();
    expect(at("planned-line-a/oil-on-the-list").textContent).toBe("onTheList");
    expect(screen.queryByTestId("planned-line-a/leek-on-the-list")).toBeNull();
    press("planned-line-a/leek-keep");
    expect(stub.choice!.keep).toHaveBeenCalledExactlyOnceWith(leek);
  });

  it("says the Pantry can't be read, with the meals still to pick", () => {
    show({ choice: { pantryUnavailable: true } });
    expect(at("planned-meals-pantry-unavailable").textContent).toBe("pantryUnavailable");
    expect(at("planned-meal-tick-a")).toBeTruthy();
  });

  it("has nothing to add once every meal was added before", () => {
    show({
      choice: {
        isAdded: () => true,
        canAdd: false,
        mealStates: new Map([
          ["a", "none"],
          ["b", "none"],
        ]),
      },
    });
    for (const id of ["a", "b"]) {
      expect(at(`planned-meal-${id}`).getAttribute("aria-label")).toContain("addedBefore");
      expect(at(`planned-meal-tick-${id}`).getAttribute("aria-checked")).toBe("false");
    }
    expect(isDisabled("header-confirm")).toBe(true);
  });

  it("changes an amount for one meal of a food several use", () => {
    const own = [line("a", "chicken"), line("b", "chicken")];

    show({ foods: [{ ...sharedFood(own), amount: 1.25 }] });
    press("planned-meals-byGroceries");

    expect(at("planned-food-chicken").getAttribute("aria-label")).toBe(
      "1.25 pound chicken, Meal a, Meal b"
    );
    expect(at("planned-food-chicken").textContent).toContain("+1");
    expect(at("planned-food-chicken-tick").getAttribute("aria-checked")).toBe("mixed");
    press("planned-food-chicken");
    const amount = at("planned-amount-b/chicken");

    expect(amount.getAttribute("aria-label")).toBe("chicken, Meal b, Tue, Dec 29 · dinner");
    // Left as it was, it stays the recipe's own line.
    fireEvent.change(amount, { target: { value: "1 pound" } });
    fireEvent.blur(amount);
    expect(stub.choice!.editAmount).not.toHaveBeenCalled();
    fireEvent.change(amount, { target: { value: "3 pound" } });
    fireEvent.blur(amount);
    expect(stub.choice!.editAmount).toHaveBeenCalledExactlyOnceWith(own[1]!.id, "3 pound");
  });

  it("submits an edit once, though it moves the food's row", () => {
    const own = line("a", "chicken");
    const food = { ...sharedFood([own]), ticked: "all" as const };
    const { again } = show({ foods: [food] });

    press("planned-meals-byGroceries");
    press("planned-food-chicken");
    fireEvent.change(at("planned-food-chicken-field"), { target: { value: "1 pound turkey" } });
    vi.mocked(stub.choice!.edit as () => void).mockImplementation(() => {
      stub.choice = { ...stub.choice, toBuy: section([{ ...food, id: "turkey", name: "turkey" }]) };
      again();
    });
    act(() => fireEvent.blur(at("planned-food-chicken-field")));

    expect(at("planned-food-turkey")).toBeTruthy();
    expect(stub.choice!.edit).toHaveBeenCalledOnce();
  });

  it("makes no edit of a line left as it opened, whatever it says by then", () => {
    const own = [line("a", "chicken"), line("b", "chicken")];
    const { again } = show({ lines: own, foods: [sharedFood(own)] });
    const doubled = own.map((was) => ({ ...was, amount: 2 }));

    press("planned-meal-a");
    press("planned-line-a/chicken");
    stub.choice = {
      ...stub.choice,
      linesOf: () => ({ toBuy: [doubled[0]], inPantry: [], inPantryCount: null }),
      toBuy: section([sharedFood(doubled)]),
    };
    again();
    fireEvent.blur(at("planned-line-a/chicken-field"));
    expect(stub.choice!.edit).not.toHaveBeenCalled();
  });

  it("saves servings once their popover closes", () => {
    show();
    press("planned-meal-servings-a-increase");
    expect(stub.planned.setServings).toHaveBeenCalledExactlyOnceWith("a", 5);
    expect(stub.planned.saveServings).not.toHaveBeenCalled();
    fireEvent.click(
      within(at("planned-meal-servings-a").parentElement!).getByText("close popover")
    );
    expect(stub.planned.saveServings).toHaveBeenCalledOnce();
  });

  it("looks further ahead, up to two weeks", () => {
    show();
    press("planned-meals-days-increase");
    expect(stub.setDays).toHaveBeenCalledExactlyOnceWith(8);
  });

  it("stops at two weeks", () => {
    stub.days = 14;
    show();
    expect(isDisabled("planned-meals-days-increase")).toBe(true);
    expect(isDisabled("planned-meals-days-decrease")).toBe(false);
  });

  it("leaves a meal whose recipe can't be read out, and says so", () => {
    show({ unreadable: ["b"] });

    expect(at("planned-meal-b").getAttribute("aria-label")).toBe(
      "Meal b, Tue, Dec 29 · unreadable"
    );
    expect(screen.queryByTestId("planned-meal-tick-b")).toBeNull();
    expect(screen.queryByTestId("planned-meal-servings-b")).toBeNull();
  });

  it("shows only the days without a meal planned", () => {
    show({ meals: [], choice: { state: "empty", canAdd: false } });

    expect(at("planned-meals-empty")).toBeTruthy();
    expect(at("planned-meals-days")).toBeTruthy();
    expect(screen.queryByTestId("planned-meals-byMeal")).toBeNull();
    expect(isDisabled("header-confirm")).toBe(true);
  });

  it("reads again what failed, in a sheet opened anew", () => {
    show({ meals: [], choice: { state: "failed", canAdd: false } });
    const retry = at("planned-meals-retry");

    press("planned-meals-retry");
    expect(stub.choice!.retry).toHaveBeenCalledOnce();
    expect(at("planned-meals-retry")).not.toBe(retry);
  });

  it("keeps the sheet, and so its choice, on a Retry once it had been ready", () => {
    show({ meals: [], choice: { state: "failed", canAdd: false, wasReady: true } });
    const retry = at("planned-meals-retry");

    press("planned-meals-retry");
    expect(stub.choice!.retry).toHaveBeenCalledOnce();
    expect(at("planned-meals-retry")).toBe(retry);
  });

  it("holds the meals' room while they load", () => {
    show({ meals: [], choice: { state: "loading", canAdd: false } });

    expect(at("planned-meals-loading")).toBeTruthy();
    expect(screen.queryByTestId("planned-meals-empty")).toBeNull();
  });
});

describe("Add planned meals, over the real choice", () => {
  /** A meal's leeks and rice, for its servings. */
  const plan = (...meals: { id: string; servings: number }[]) => {
    stub.planned = {
      today: "2026-12-28",
      meals: meals.map((own) => ({ ...meal(own.id), ...own })),
      isLoading: false,
      isFailed: false,
      retry: vi.fn(),
      setServings: vi.fn(),
      saveServings: async () => true,
    };
    stub.foods = meals.map(({ servings }) => ({
      state: "ready",
      foods: ["leek", "rice"].map((name, order) => ({
        id: `l-${name}`,
        lineId: `l-${name}`,
        ingredientId: `i-${name}`,
        ingredientName: name,
        amount: servings / 2,
        unit: null,
        systemUsed: "metric",
        order,
        alternativeIds: [],
      })),
    }));
  };
  const leekOf = (id: string) => `planned-line-${id}/l-leek`;
  const write = (testID: string, text: string) => {
    press(testID);
    fireEvent.change(at(`${testID}-field`), { target: { value: text } });
  };
  let create: (input: unknown) => unknown;
  let addedMeals: () => unknown;
  let sent: { name: string; amount: number; plannedMeal: { id: string } }[][];

  async function open(view: "byMeal" | "byGroceries" = "byMeal") {
    const adapter = fakePlatformAdapter();
    const { Providers, queryClient } = fakeServer(
      {
        "groceries.list": () => ({ groceries: [], recurringGroceries: [], recipeMap: {} }),
        "groceries.addedMeals": () => addedMeals(),
        "groceries.create": (input) => {
          sent.push(input as (typeof sent)[number]);

          return create(input);
        },
        "pantry.entries": () => [],
        "pantry.addFood": () => new Promise(() => {}),
        "config.units": () => ({}),
        "config.ingredientWords": () => ({}),
      },
      adapter
    );
    const { rerender } = render(<AddPlannedMealsScreen />, { wrapper: Providers });

    await waitFor(() => expect(isDisabled("header-confirm")).toBe(false));
    if (view === "byGroceries") press("planned-meals-byGroceries");
    else press("planned-meal-a");

    return {
      queryClient,
      toast: vi.mocked(adapter.toast.show),
      /** As the plan is by now. */
      again: () => rerender(<AddPlannedMealsScreen />),
    };
  }
  /** What was last sent of the leeks, by meal. */
  const leeks = () =>
    Object.fromEntries(
      (sent.at(-1) ?? []).flatMap(({ name, amount, plannedMeal }) =>
        name.includes("leek") ? [[plannedMeal.id, amount]] : []
      )
    );

  beforeEach(() => {
    vi.clearAllMocks();
    stub.choice = null;
    stub.days = 7;
    sent = [];
    addedMeals = () => [];
    create = () => ({ ids: [], added: { shareIds: [], unamounted: [] } });
    plan({ id: "a", servings: 4 });
  });

  it("adds the line still being written, as written", async () => {
    await open();
    write(leekOf("a"), "3 leek");
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ a: 3 });
  });

  /** The server's own refusal: a plain error is a lost connection, which queues the add. */
  const failAdds = () => {
    create = () =>
      Promise.reject(
        TRPCClientError.from({
          error: {
            message: "down",
            code: -32603,
            data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
          },
        })
      );
  };

  it("retries a failed add with the line still being written", async () => {
    failAdds();
    const { toast } = await open();
    const retry = () => toast.mock.calls.findLast(([shown]) => shown.onActionPress)?.[0];

    press("header-confirm");
    await waitFor(() => expect(retry()).toBeDefined());
    expect(leeks()).toEqual({ a: 2 });
    write(leekOf("a"), "3 leek");
    act(() => retry()!.onActionPress!());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(leeks()).toEqual({ a: 3 });
  });

  it("retries nothing while nothing is ticked", async () => {
    failAdds();
    const { toast } = await open();
    const retry = () => toast.mock.calls.findLast(([shown]) => shown.onActionPress)?.[0];

    press("header-confirm");
    await waitFor(() => expect(retry()).toBeDefined());
    create = () => ({ ids: [], added: { shareIds: [], unamounted: [] } });
    press("planned-meals-toggle");
    await act(async () => retry()!.onActionPress!());
    expect(sent).toHaveLength(1);
    expect(stub.closeSheet).not.toHaveBeenCalled();
  });

  it("writes a line down at the servings it was written at, before they change", async () => {
    const { again } = await open();

    stub.planned.setServings = (id: string, servings: number) => plan({ id, servings });
    again();
    write(leekOf("a"), "big leek");
    press("planned-meal-servings-a-increase");
    again();
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ a: 2 });
    expect(sent[0]).toContainEqual(expect.objectContaining({ name: "rice", amount: 2.5 }));
  });

  it.each([
    ["the days change", "planned-meals-days-increase"],
    ["the view changes", "planned-meals-byGroceries"],
  ])("writes a line down before %s", async (_, control) => {
    await open();
    write(leekOf("a"), "3 leek");
    press(control);
    expect(screen.queryByTestId(`${leekOf("a")}-field`)).toBeNull();
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ a: 3 });
  });

  it("leaves a line kept while it is written unticked", async () => {
    await open();
    write(leekOf("a"), "3 leek");
    press(`${leekOf("a")}-keep`);
    await waitFor(() => expect(at("planned-meal-pantry-a")).toBeTruthy());

    expect(at(`${leekOf("a")}-tick`).getAttribute("aria-checked")).toBe("false");
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({});
  });

  it("takes a line opened and left as it was along at the servings changed since", async () => {
    const { again } = await open();

    press(leekOf("a"));
    plan({ id: "a", servings: 8 });
    again();
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ a: 4 });
    expect(sent[0]).toContainEqual(expect.objectContaining({ name: "leek", lineFoodId: "i-leek" }));
  });

  it("writes an edit in By groceries to the meal it was opened for", async () => {
    const { again } = await open("byGroceries");

    write("planned-food-leek|", "9 leek");
    plan({ id: "b", servings: 4 }, { id: "a", servings: 4 });
    again();
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ a: 9, b: 2 });
  });

  it("writes an edit whose meal is gone to no other", async () => {
    const { again } = await open("byGroceries");

    write("planned-food-leek|", "9 leek");
    plan({ id: "b", servings: 4 });
    again();
    press("header-confirm");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(leeks()).toEqual({ b: 2 });
  });

  it("counts nothing read or chosen in one household in the next", async () => {
    const { queryClient } = await open();
    const inHousehold = (id: string) =>
      act(async () => {
        queryClient.setQueryData(keyOf("households.get"), { household: { id, users: [] } });
        // The client tells its readers a turn later.
        await new Promise((resolve) => setTimeout(resolve));
      });

    // The first household read is no change.
    await inHousehold("h1");
    expect(at("planned-meal-a").getAttribute("aria-expanded")).toBe("true");

    addedMeals = () => Promise.reject(new Error("down"));
    await inHousehold("h2");
    await act(async () => {
      await queryClient.resetQueries({ queryKey: [["groceries", "addedMeals"]] });
    });
    await waitFor(() => expect(at("planned-meals-failed")).toBeTruthy());
    expect(isDisabled("header-confirm")).toBe(true);
  });
});
