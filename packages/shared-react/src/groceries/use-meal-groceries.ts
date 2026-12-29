import { useEffect, useRef, useState } from "react";

import type { EditedIngredient } from "@norish/shared/lib/grocery-lines";
import { editedIngredientOf } from "@norish/shared/lib/grocery-lines";
import { pantryEntriesFor } from "@norish/shared/lib/pantry";

import type { MealFood, MealLine, TickState } from "./meal-choice";
import type { UndoableAdd } from "./types";
import type { OpenLine } from "./use-line-draft";
import type { ScaledFood } from "./use-lines-to-buy";
import { useSpellingRules, useUnitsQuery } from "../config";
import { useConnectivity } from "../offline/react/connectivity";
import { useOverdue } from "../offline/react/use-overdue";
import { toastFailure, usePlatform } from "../platform";
import { useToday } from "../reader";
import { countOf, foodRows, linesToTick, tickStateOf } from "./meal-choice";
import { useAddedMeals } from "./use-added-meals";
import { SERVINGS_REFUSED, useGroceriesMutations } from "./use-groceries-mutations";
import { useGroceriesPantryAndCatalogueSubscriptions } from "./use-groceries-pantry-and-catalogue-subscriptions";
import { useOnTheList } from "./use-groceries-query";
import { groceryOf, useLinesToBuy } from "./use-lines-to-buy";

/** A Planned Meal with its foods to buy, scaled to `servings`. */
export type MealToBuy = {
  id: string;
  servings: number;
  state: "ready" | "loading" | "unreadable";
  foods: ScaledFood[];
  /** A linked recipe of it, or how its lines read, may still come. */
  isPartial?: boolean;
};

/** A meal as the panel showed it without the Pantry, its recipe or a part of that. */
type EarlyMeal = {
  /** The lines it had. */
  shown: ReadonlySet<string>;
  /** Whether those started ticked, as with the Pantry they do. */
  isTicked: boolean;
};

/** What the panel shows: the first of these that holds. */
type PanelState = "failed" | "empty" | "loading" | "ready";

/** The adds begun by any opening of the panel: a failed one's Retry outlives the one it came from. */
const adds = { started: 0 };
const startAdd = () => ++adds.started;
const isLatestAdd = (turn: number) => adds.started === turn;

const without = <V>(record: Record<string, V>, ids: readonly string[]) =>
  Object.fromEntries(Object.entries(record).filter(([id]) => !ids.includes(id)));

/**
 * What _Add planned meals_ puts on the list: which meals and which of their lines are ticked, the
 * same choice a meal at a time and a food at a time, and the one add with its Undo. A meal starts
 * ticked unless groceries were added for it before. It lives as long as the panel is open.
 */
export function useMealGroceries(
  meals: readonly MealToBuy[],
  {
    locale,
    plan,
    onAdded,
  }: {
    locale: string;
    /** The read the meals come from, and what saves the servings changed there. */
    plan: {
      isLoading: boolean;
      isFailed: boolean;
      retry: () => void;
      saveServings: () => Promise<boolean>;
    };
    onAdded: () => void;
  }
) {
  const today = useToday();
  const { toast } = usePlatform();
  const { isOffline, probeNow } = useConnectivity();
  const { units } = useUnitsQuery();
  const rules = useSpellingRules();
  const { addForMeals, undoMealAdd } = useGroceriesMutations();
  // Only what the member chose; the rest follows the Pantry and what was added before.
  const [mealTicks, setMealTicks] = useState<Record<string, boolean>>({});
  /** Deselect all came last: a meal that comes later starts unticked too. */
  const [noLaterMeals, setNoLaterMeals] = useState(false);
  const [lineTicks, setLineTicks] = useState<Record<string, boolean>>({});
  /** The lines ticked or unticked by themselves, whatever they are now. */
  const [handled, setHandled] = useState<ReadonlySet<string>>(() => new Set());
  /** What comes late for these meals shows, and changes no choice made without it. */
  const [early, setEarly] = useState<Record<string, EarlyMeal>>({});
  const [edits, setEdits] = useState<Record<string, EditedIngredient>>({});
  /** The edits as of this turn, for what acts on them right after one. */
  const editsRef = useRef(edits);
  /** The line being written, which whatever changes or adds the choice submits first. */
  const openLineRef: OpenLine = useRef(null);
  const submitOpenLine = () => openLineRef.current?.();
  const addingRef = useRef(false);
  const latestAddRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const added = useAddedMeals();
  /** The meals added before as this add began, which its own do not join while the panel is open. */
  const [addedThen, setAddedThen] = useState<ReadonlySet<string> | null>(null);

  useGroceriesPantryAndCatalogueSubscriptions();

  const foods = meals.flatMap((meal) =>
    meal.foods.map((food): MealFood => ({ ...food, id: `${meal.id}/${food.id}`, mealId: meal.id }))
  );
  const { pantry, keptFor, isOnTheList, keepLine } = useLinesToBuy(foods, edits);
  const { isOverdue } = useOverdue(!pantry.isRead && pantry.isFetching);
  // Offline, or in time, a read that hangs answers no more than one that failed.
  const pantryUnavailable = pantry.isUnavailable || ((isOffline || isOverdue) && !pantry.isRead);
  const onTheList = useOnTheList(pantry.items);
  const lineOf = (food: MealFood, edited?: EditedIngredient): MealLine => {
    const { name, amount, unit } = edited ?? { ...food, name: food.ingredientName };
    const item = edited ? { ingredientName: name } : food;

    return {
      id: food.id,
      mealId: food.mealId,
      food,
      name,
      amount,
      unit: unit ?? null,
      ingredientId: edited ? null : (food.ingredientId ?? null),
      stock: pantryEntriesFor(today, pantry.items, item, rules),
    };
  };
  const lines = foods.map((food) => lineOf(food, edits[food.id]));
  const isAdding = addedThen !== null;
  const isAdded = (mealId: string) => (addedThen ?? added.ids).has(mealId);
  const isOn = (mealId: string) => mealTicks[mealId] ?? (!noLaterMeals && !isAdded(mealId));
  // As the recipes say them: what a line starts as is no edit's to change.
  const planned = lines.map((line) => (edits[line.id] ? lineOf(line.food) : line));
  /** What is to buy with these meals on too: every line of theirs while the Pantry can't be read. */
  const wantedWith = (mealIds: readonly string[]) =>
    linesToTick(planned, (id) => mealIds.includes(id) || isOn(id), units);
  // Without the Pantry nothing starts ticked; a meal ticked by hand still ticks its lines.
  const wanted = pantryUnavailable ? new Set<string>() : wantedWith([]);
  const startsTicked = ({ id, mealId, food }: MealLine): boolean => {
    const was = early[mealId];

    if (!was) return wanted.has(id);
    if (was.shown.has(id)) return was.isTicked && wanted.has(id);
    // A line shown whole that turns out to name several foods: each goes as the line did.
    const whole = `${mealId}/${food.lineId}`;

    return was.shown.has(whole) && (lineTicks[whole] ?? (was.isTicked && wanted.has(whole)));
  };
  const ticked = new Set(
    lines.flatMap((line) => ((lineTicks[line.id] ?? startsTicked(line)) ? [line.id] : []))
  );
  const linesOfMeal = (mealId: string) => lines.filter((line) => line.mealId === mealId);

  const mealTicked = (mealId: string): TickState => {
    const own = linesOfMeal(mealId);

    // Nothing of it is to buy: on, it is as ticked as it gets.
    if (tickStateOf(own, ticked) === "none") {
      const wantsNone = !own.some((line) => wanted.has(line.id));
      const wasLeftOut = early[mealId]?.isTicked === false && !mealTicks[mealId];

      return isOn(mealId) && wantsNone && !pantryUnavailable && !wasLeftOut ? "all" : "none";
    }
    const all = wantedWith([mealId]);

    return own.every((line) => ticked.has(line.id) || !all.has(line.id)) ? "all" : "some";
  };
  const readable = meals.flatMap((meal) => (meal.state === "ready" ? [meal.id] : []));
  const mealStates = new Map(readable.map((id) => [id, mealTicked(id)]));

  const mealCount = countOf([...mealStates.values()]);
  const isEveryMeal = mealCount.selected === mealCount.total;

  /** What starts ticked of these meals, as ticks that stay as the Pantry changes. */
  const ticksOf = (mealIds: string[]) => {
    const toTick = wantedWith(mealIds);

    return Object.fromEntries(
      lines.flatMap(({ id, mealId }) =>
        mealIds.includes(mealId) && toTick.has(id) ? [[id, true]] : []
      )
    );
  };
  /** Ticks these lines, or unticks them once all are. */
  const toggleLines = (own: readonly MealLine[]) => {
    const on = tickStateOf(own, ticked) !== "all";

    submitOpenLine();
    setHandled((prev) => new Set([...prev, ...own.map((line) => line.id)]));
    setLineTicks((prev) => ({ ...prev, ...Object.fromEntries(own.map((line) => [line.id, on])) }));
  };
  /** Reads a line's text as the member wrote it here; it is only text from then on, and stays
   * ticked, or not, as the Pantry changes. A line gone meanwhile takes no edit. */
  const edit = (lineId: string, text: string) => {
    const line = lines.find(({ id }) => id === lineId);

    if (!line) return;
    editsRef.current = {
      ...editsRef.current,
      [lineId]: editedIngredientOf(text, line.food, units),
    };
    setEdits(editsRef.current);
    setLineTicks((prev) => ({ ...prev, [lineId]: ticked.has(lineId) }));
  };
  // By food, only the meals taken along: those ticked, and any line ticked or unticked by itself.
  const shown = lines.filter(({ id, mealId }) => isOn(mealId) || ticked.has(id) || handled.has(id));
  /** One section of By groceries. */
  const sectionOf = (own: MealLine[]) => {
    const foods = foodRows(own, ticked, units, locale);

    return {
      foods,
      count: countOf(foods.map((food) => food.ticked)),
      isAll: foods.every((food) => food.ticked === "all"),
      toggleAll: () => toggleLines(own),
    };
  };

  const add = (): Promise<void> => {
    if (addingRef.current) return Promise.resolve();
    submitOpenLine();
    const servingsOf = new Map(meals.map((meal) => [meal.id, meal.servings]));
    const picked = lines.flatMap(({ id, mealId, food }) => {
      const servings = servingsOf.get(mealId)!;

      return ticked.has(id)
        ? [
            groceryOf(food, editsRef.current[id], {
              id: mealId,
              servings,
              mealServings: servings,
              addedBefore: isAdded(mealId),
            }),
          ]
        : [];
    });

    if (picked.length === 0) return Promise.resolve();
    addingRef.current = true;
    const turn = startAdd();

    setAddedThen(added.ids);

    const succeed = (done: UndoableAdd | null) => {
      toast.show({
        severity: "success",
        title: toast.translate("groceries.plannedMeals.added"),
        ...(done && {
          actionLabel: toast.translate("groceries.pantry.undo"),
          onActionPress: () => undoMealAdd(done),
          onlyHere: true,
        }),
      });
      // It may be answered after its panel closed, and another opened.
      if (isOpenRef.current) onAdded();
    };
    // Only at the servings shown: one of their changes on its way may still be refused.
    return addForMeals(picked, plan.saveServings()).then(succeed, (error: unknown) => {
      addingRef.current = false;
      setAddedThen(null);
      // Its save has said why already.
      if (error === SERVINGS_REFUSED) return;
      toastFailure(toast, error, () =>
        toast.show({
          severity: "warning",
          title: toast.translate("groceries.plannedMeals.addFailed"),
          actionLabel: toast.translate("common.actions.retry"),
          // The choice may have changed since; after a later add this one would buy it twice.
          onActionPress: () => {
            if (isLatestAdd(turn)) void latestAddRef.current();
          },
          onlyHere: true,
        })
      );
    });
  };
  const isOpenRef = useRef(false);

  useEffect(() => {
    isOpenRef.current = true;

    return () => {
      isOpenRef.current = false;
    };
  }, []);

  const state: PanelState =
    plan.isFailed || added.isFailed
      ? "failed"
      : meals.length === 0 && !plan.isLoading
        ? "empty"
        : plan.isLoading ||
            (pantry.isLoading && !pantryUnavailable) ||
            added.isLoading ||
            meals.every((meal) => meal.state === "loading")
          ? "loading"
          : "ready";

  const shownEarly =
    state === "ready"
      ? meals.filter(
          (meal) =>
            !early[meal.id] &&
            meal.state !== "loading" &&
            (pantryUnavailable || meal.state === "unreadable" || meal.isPartial)
        )
      : [];

  if (shownEarly.length > 0) {
    setEarly({
      ...early,
      ...Object.fromEntries(
        shownEarly.map(({ id, state: read }): [string, EarlyMeal] => [
          id,
          {
            shown: new Set(linesOfMeal(id).map((line) => line.id)),
            isTicked: read === "ready" && !pantryUnavailable,
          },
        ])
      ),
    });
  }

  const isWaiting = state === "loading" || meals.some((meal) => meal.state === "loading");

  // A read may hang: the probe's deadline then says Offline, where what is held is enough.
  useEffect(() => {
    if (isWaiting) probeNow();
  }, [isWaiting, probeNow]);

  const canAdd = state === "ready" && ticked.size > 0 && !isAdding && !isWaiting;
  /** Only what may be added by now; once closed, a failed add's Retry sends what it left. */
  const addNow = () => (canAdd || !isOpenRef.current ? add() : Promise.resolve());

  useEffect(() => {
    latestAddRef.current = addNow;
  });

  return {
    state,
    /** Reads again what failed. */
    retry: () => {
      if (plan.isFailed) plan.retry();
      if (added.isFailed) added.retry();
    },
    /** Nothing starts ticked, which the panel says while it has meals to show. */
    pantryUnavailable: pantryUnavailable && state !== "failed" && state !== "empty",
    isAdded,
    /** A meal's lines, to buy and in the Pantry, and how many of the latter are ticked. */
    linesOf: (mealId: string) => {
      const own = linesOfMeal(mealId);
      const inPantry = own.filter((line) => line.stock.length > 0);

      return {
        toBuy: own.filter((line) => line.stock.length === 0),
        inPantry,
        inPantryCount: countOf(inPantry.map((line) => tickStateOf([line], ticked))),
      };
    },
    /** How much of each meal that can be read is ticked. */
    mealStates,
    mealCount,
    /** Every meal has something ticked: Select all is Deselect all. */
    isEveryMeal,
    toggleMeal: (mealId: string) => {
      const on = mealStates.get(mealId) !== "all";
      const own = linesOfMeal(mealId).map((line) => line.id);

      submitOpenLine();
      setMealTicks((prev) => ({ ...prev, [mealId]: on }));
      setLineTicks((prev) => ({ ...without(prev, own), ...(on && ticksOf([mealId])) }));
    },
    /** Ticks every meal here, or unticks them all, those that come later too. */
    toggleMeals: () => {
      submitOpenLine();
      setNoLaterMeals(isEveryMeal);
      setMealTicks(isEveryMeal ? {} : Object.fromEntries(readable.map((id) => [id, true])));
      setLineTicks(isEveryMeal ? {} : ticksOf(readable));
    },
    toBuy: sectionOf(shown.filter((line) => line.stock.length === 0)),
    inPantry: sectionOf(shown.filter((line) => line.stock.length > 0)),
    isTicked: (line: MealLine) => ticked.has(line.id),
    toggleLines,
    edit,
    openLineRef,
    submitOpenLine,
    /** Reads what is typed as a line's amount alone, which keeps the name the line has by now: by
     * itself it would be read with the recipe's. */
    editAmount: (lineId: string, text: string) => {
      const line = lines.find(({ id }) => id === lineId);

      edit(lineId, !line || line.name === line.food.ingredientName ? text : `${text} ${line.name}`);
    },
    canKeep: (line: MealLine) => keptFor(line.food) === null,
    isOnTheList: (line: MealLine) => isOnTheList(line.food, onTheList),
    /** "We keep this": the food goes in the Pantry, and its lines take their section's default. */
    keep: (line: MealLine) => {
      submitOpenLine();
      const edited = editsRef.current;
      const nameOf = ({ id, food }: MealLine) => edited[id]?.name ?? food.ingredientName;
      const own = lines.flatMap((other) => (nameOf(other) === nameOf(line) ? [other.id] : []));

      keepLine(line.food, edited[line.id]?.name);
      setLineTicks((prev) => ({
        ...without(prev, own),
        // An edited line's default is its recipe's food, not the one kept here.
        ...Object.fromEntries(own.flatMap((id) => (edited[id] ? [[id, false]] : []))),
      }));
    },
    canAdd,
    add: addNow,
  };
}

export type MealGroceriesChoice = ReturnType<typeof useMealGroceries>;
