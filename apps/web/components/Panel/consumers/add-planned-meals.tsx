"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { LineRow, LinesCard, RowChevron } from "@/components/Panel/consumers/grocery-lines";
import Panel, { PanelPortal } from "@/components/Panel/Panel";
import { RoundCheckbox } from "@/components/round-checkbox";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { NeedsConnection } from "@/components/shared/needs-connection";
import { ServingsPopover } from "@/components/shared/servings-popover";
import { ServingsStepper } from "@/components/shared/servings-stepper";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import {
  CalendarIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { Button, Chip, Input, Popover, Skeleton, Tabs } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { FoodRow, MealLine } from "@norish/shared-react/groceries";
import { usePlannedMeals } from "@norish/shared-react/calendar";
import { slotTranslationKeys } from "@norish/shared-react/calendar/todays-meals";
import { useMealGroceries } from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { useDevicePreference } from "@norish/shared-react/reader";
import { useMealFoods } from "@norish/shared-react/recipes";
import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";
import { parseDateKey } from "@norish/shared/lib/helpers";
import {
  cssHeaderControl,
  cssHeaderIcon,
  cssHeaderTab,
  cssHeaderTabList,
} from "@norish/web/config/css-tokens";

const VIEWS = ["byMeal", "byGroceries"] as const;

type View = (typeof VIEWS)[number];
type PlannedMeal = ReturnType<typeof usePlannedMeals>["meals"][number];
type Choice = ReturnType<typeof useMealGroceries>;

/** Between a food's lines and a meal's: the ground an opened row stands on. */
const OPENED_CLASS = "bg-surface-secondary/30";

/** "Today · Dinner", "Mon, Dec 28 · Lunch". */
function useMealTime(today: string) {
  const locale = useLocale();
  const tSlots = useTranslations("common.slots");
  const tMobile = useTranslations("calendar.mobile");
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });

  return ({ date, slot }: PlannedMeal, instead?: string) =>
    `${date === today ? tMobile("today") : day.format(parseDateKey(date))} · ${
      instead ?? tSlots(slotTranslationKeys[slot])
    }`;
}

/** How many days ahead the panel looks, today first. */
function DaysPopover({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  const t = useTranslations("groceries.plannedMeals");

  return (
    <Popover>
      <Button className={`ms-auto shrink-0 px-3 ${cssHeaderControl}`} size="sm" variant="tertiary">
        {t("dayCount", { count: days })}
        <ChevronDownIcon aria-hidden className={cssHeaderIcon} />
      </Button>
      <PanelPortal>
        <Popover.Content placement="bottom end">
          <Popover.Dialog className="flex items-center gap-4">
            <span className="text-sm font-medium">{t("days")}</span>
            <ServingsStepper
              decreaseLabel={t("fewerDays")}
              increaseLabel={t("moreDays")}
              max={PLANNED_MEALS_DAYS_MAX}
              servings={days}
              onChange={onChange}
            />
          </Popover.Dialog>
        </Popover.Content>
      </PanelPortal>
    </Popover>
  );
}

function ViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const t = useTranslations("groceries.plannedMeals");

  return (
    <Tabs
      className="min-w-0"
      selectedKey={view}
      onSelectionChange={(key) => onChange(key === "byGroceries" ? "byGroceries" : "byMeal")}
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label={t("title")} className={cssHeaderTabList}>
          {VIEWS.map((id) => (
            <Tabs.Tab key={id} className={cssHeaderTab} id={id}>
              {t(id)}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

/** One line of one meal, as adding one recipe draws it. */
function MealLineRow({ line, choice }: { line: MealLine; choice: Choice }) {
  return (
    <LineRow
      amount={line.amount}
      ingredientId={line.ingredientId}
      isOnTheList={choice.isOnTheList(line)}
      name={line.name}
      stock={line.stock}
      ticked={choice.isTicked(line) ? "all" : "none"}
      unit={line.unit}
      onEdit={(text) => choice.edit(line, text)}
      onKeep={choice.canKeep(line) ? () => choice.keep(line) : undefined}
      onToggle={() => choice.toggleLines([line])}
    />
  );
}

/** An opened meal: what it needs, and what of that is in the Pantry as a section of its own. */
function OpenedMeal({ mealId, choice }: { mealId: string; choice: Choice }) {
  const t = useTranslations("groceries.panel");
  const { toBuy, inPantry } = choice.linesOf(mealId);

  return (
    <div className={`border-border divide-border divide-y border-t ${OPENED_CLASS}`}>
      {toBuy.map((line) => (
        <MealLineRow key={line.id} choice={choice} line={line} />
      ))}
      {inPantry.length > 0 ? (
        <div className="p-3">
          <LinesCard
            className=""
            count={{ selected: inPantry.filter(choice.isTicked).length, total: inPantry.length }}
            data-testid="meal-pantry-section"
            name={t("inPantry")}
          >
            {inPantry.map((line) => (
              <MealLineRow key={line.id} choice={choice} line={line} />
            ))}
          </LinesCard>
        </div>
      ) : null}
      {toBuy.length + inPantry.length === 0 ? (
        <p className="text-muted px-4 py-3">{t("noIngredients")}</p>
      ) : null}
    </div>
  );
}

function MealRow({
  meal,
  time,
  isUnreadable,
  choice,
  onServings,
  onServingsChosen,
}: {
  meal: PlannedMeal;
  time: string;
  isUnreadable: boolean;
  choice: Choice;
  onServings: (servings: number) => void;
  /** Their popover closed. */
  onServingsChosen: () => void;
}) {
  const t = useTranslations("groceries.plannedMeals");
  const tPanel = useTranslations("groceries.panel");
  const tDetail = useTranslations("recipes.detail");
  const [isOpen, setIsOpen] = useState(false);
  // None while its recipe loads or can't be read.
  const ticked = choice.mealStates.get(meal.id);
  const text = (
    <>
      <span className={`line-clamp-2 text-base break-words ${isUnreadable ? "text-muted" : ""}`}>
        {meal.name}
      </span>
      <span className="text-muted flex flex-wrap items-center gap-x-1.5 text-sm">
        {time}
        {choice.isAdded(meal.id) ? (
          <Chip size="sm" variant="soft">
            {t("addedBefore")}
          </Chip>
        ) : null}
      </span>
    </>
  );

  return (
    <div data-meal-id={meal.id} data-testid="planned-meal">
      <div className="relative flex min-h-12 items-center gap-2 py-3 ps-4 pe-3">
        {ticked ? (
          <RoundCheckbox
            aria-label={meal.name}
            className="z-10 me-1"
            isIndeterminate={ticked === "some"}
            isSelected={ticked === "all"}
            size="lg"
            onChange={() => choice.toggleMeal(meal.id)}
          />
        ) : isUnreadable ? (
          <ExclamationCircleIcon aria-hidden className="text-muted me-1 size-6 shrink-0" />
        ) : (
          <Skeleton className="me-1 size-6 shrink-0 rounded-full" />
        )}
        {ticked ? (
          // The whole row opens it; the tick and the servings lie over it.
          <button
            aria-expanded={isOpen}
            className="min-w-0 flex-1 cursor-pointer text-start after:absolute after:inset-0"
            type="button"
            onClick={() => setIsOpen(!isOpen)}
          >
            {text}
          </button>
        ) : (
          <div className="min-w-0 flex-1">{text}</div>
        )}
        {isUnreadable ? null : (
          <ServingsPopover
            className="z-10 shrink-0"
            isDisabled={choice.isOffline}
            labels={{
              servings: tPanel("servings"),
              decrease: tDetail("decreaseServings"),
              increase: tDetail("increaseServings"),
            }}
            placement="bottom end"
            servings={meal.servings}
            onChange={onServings}
            onOpenChange={(open) => {
              if (!open) onServingsChosen();
            }}
          />
        )}
        {ticked ? <RowChevron isOpen={isOpen} /> : null}
      </div>
      {isOpen && ticked ? <OpenedMeal choice={choice} mealId={meal.id} /> : null}
    </div>
  );
}

/** What one meal needs of a food several use, written as its amount alone. */
function MealAmount({
  line,
  mealName,
  time,
  onEdit,
}: {
  line: MealLine;
  mealName: string;
  time: string;
  onEdit: (text: string) => void;
}) {
  const { formatAmountUnit } = useUnitFormatter();
  const shown = formatAmountUnit(line.amount, line.unit);
  const [draft, setDraft] = useState<string | null>(null);
  const submit = () => {
    // Alone, an amount keeps the recipe's name for the food, so a new name goes along.
    if (draft !== null && draft.trim() !== shown) {
      onEdit(line.name === line.food.ingredientName ? draft : `${draft} ${line.name}`);
    }
    setDraft(null);
  };

  return (
    <div className="flex items-center gap-3 py-2 pe-3">
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-base break-words">{mealName}</div>
        <div className="text-muted text-sm">{time}</div>
      </div>
      <Input
        aria-label={`${line.name}, ${mealName}, ${time}`}
        className="text-accent field-sizing-content w-auto max-w-36 min-w-24 shrink-0 text-base"
        style={{ fontSize: "16px" }}
        value={draft ?? shown}
        variant="secondary"
        onBlur={submit}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
    </div>
  );
}

function FoodLines({
  food,
  meals,
  timeOf,
  choice,
}: {
  food: FoodRow;
  meals: Map<string, PlannedMeal>;
  timeOf: (meal: PlannedMeal) => string;
  choice: Choice;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [line] = food.lines;
  const users = [...new Set(food.lines.map(({ mealId }) => mealId))];
  const isShared = food.lines.length > 1;

  if (!line) return null;

  return (
    <div data-testid="planned-food">
      <LineRow
        amount={food.amount}
        detail={
          <span className="text-muted flex w-full min-w-0 gap-1 text-sm">
            <span className="truncate">{meals.get(line.mealId)?.name}</span>
            {users.length > 1 ? <span className="shrink-0">+{users.length - 1}</span> : null}
          </span>
        }
        expand={isShared ? { isOpen, onPress: () => setIsOpen(!isOpen) } : undefined}
        ingredientId={food.ingredientId}
        isOnTheList={choice.isOnTheList(line)}
        name={food.name}
        stock={line.stock}
        ticked={food.ticked}
        unit={food.unit}
        onEdit={(text) => choice.edit(line, text)}
        onKeep={choice.canKeep(line) ? () => choice.keep(line) : undefined}
        onToggle={() => choice.toggleLines(food.lines)}
      />
      {isOpen && isShared ? (
        <div className={`border-border border-t ps-13 ${OPENED_CLASS}`}>
          <div className="divide-border divide-y">
            {food.lines.map((own) => {
              const meal = meals.get(own.mealId);

              return meal ? (
                <MealAmount
                  key={own.id}
                  line={own}
                  mealName={meal.name}
                  time={timeOf(meal)}
                  onEdit={(text) => choice.edit(own, text)}
                />
              ) : null;
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ByGroceries({
  meals,
  timeOf,
  choice,
}: {
  meals: PlannedMeal[];
  timeOf: (meal: PlannedMeal) => string;
  choice: Choice;
}) {
  const t = useTranslations("groceries.panel");
  const mealOf = new Map(meals.map((meal) => [meal.id, meal]));
  const { toBuy, inPantry } = choice.foods;

  if (toBuy.length + inPantry.length === 0) {
    return <p className="text-muted px-1 py-3">{t("noIngredients")}</p>;
  }

  const section = (foods: FoodRow[], name: string, testId: string) =>
    foods.length > 0 ? (
      <LinesCard
        count={{
          selected: foods.filter((food) => food.ticked !== "none").length,
          total: foods.length,
        }}
        data-testid={testId}
        name={name}
        toggleAll={{
          isAll: foods.every((food) => food.ticked === "all"),
          onPress: () => choice.toggleLines(foods.flatMap((food) => food.lines)),
        }}
      >
        {foods.map((food) => (
          <FoodLines key={food.id} choice={choice} food={food} meals={mealOf} timeOf={timeOf} />
        ))}
      </LinesCard>
    ) : null;

  return (
    <>
      {section(toBuy, t("toBuy"), "to-buy-section")}
      {section(inPantry, t("inPantry"), "pantry-section")}
    </>
  );
}

function MealsSkeleton() {
  return Array.from({ length: 6 }, (_, index) => (
    <div key={index} className="flex min-h-12 items-center gap-3 px-4 py-3">
      <Skeleton className="size-6 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2 py-1">
        <Skeleton className="h-4 w-3/5 rounded" />
        <Skeleton className="h-3 w-2/5 rounded" />
      </div>
      <Skeleton className="h-8 w-14 shrink-0 rounded-full" />
    </div>
  ));
}

/** The panel's content, mounted while it is open: each opening starts from what is to buy. */
function AddPlannedMealsContent({ onClose }: { onClose: () => void }) {
  const t = useTranslations("groceries.plannedMeals");
  const tPanel = useTranslations("groceries.panel");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [days, setDays] = useDevicePreference("plannedMealsDays");
  const [view, setView] = useState<View>("byMeal");
  const planned = usePlannedMeals(days);
  const { meals } = planned;
  const foods = useMealFoods(meals);
  const choice = useMealGroceries(
    meals.map(({ id, servings }, index) => ({ id, servings, ...foods[index]! })),
    { locale, onAdded: onClose }
  );
  const timeOf = useMealTime(planned.today);

  useIngredientIcons(foods.flatMap((own) => own.foods.map((food) => food.ingredientId)));

  const isFailed = planned.isFailed || choice.isFailed;
  const isEmpty = !planned.isLoading && meals.length === 0;
  const states = [...choice.mealStates.values()];
  const selected = states.filter((state) => state !== "none").length;

  let body: ReactNode;

  if (isFailed) {
    body = (
      <div className="border-border bg-surface rounded-xl border px-4 py-2">
        <EmptyState
          action={
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => {
                if (planned.isFailed) planned.retry();
                if (choice.isFailed) choice.retry();
              }}
            >
              {tActions("retry")}
            </Button>
          }
          icon={ExclamationTriangleIcon}
          title={t("failed")}
          variant="row"
        />
      </div>
    );
  } else if (isEmpty) {
    body = (
      <div className="border-border bg-surface rounded-xl border px-4 py-2">
        <EmptyState icon={CalendarIcon} title={t("empty")} variant="row" />
      </div>
    );
  } else if (planned.isLoading || choice.isLoading) {
    body = (
      <LinesCard data-testid="planned-meals-loading" name={t("meals")}>
        <MealsSkeleton />
      </LinesCard>
    );
  } else if (view === "byGroceries") {
    body = <ByGroceries choice={choice} meals={meals} timeOf={timeOf} />;
  } else {
    body = (
      <LinesCard
        count={{ selected, total: states.length }}
        data-testid="meals-section"
        name={t("meals")}
        toggleAll={
          states.length > 0
            ? { isAll: selected === states.length, onPress: choice.toggleMeals }
            : undefined
        }
      >
        {meals.map((meal, index) => {
          const isUnreadable = foods[index]!.state === "unreadable";

          return (
            <MealRow
              key={meal.id}
              choice={choice}
              isUnreadable={isUnreadable}
              meal={meal}
              time={timeOf(meal, isUnreadable ? t("unreadable") : undefined)}
              onServings={(servings) => planned.setServings(meal.id, servings)}
              onServingsChosen={planned.saveServings}
            />
          );
        })}
      </LinesCard>
    );
  }

  return (
    <>
      <Panel.Body fills>
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          {isFailed || isEmpty ? null : <ViewTabs view={view} onChange={setView} />}
          <DaysPopover days={days} onChange={setDays} />
        </div>
        {choice.pantryUnavailable && !isFailed && !isEmpty ? (
          <p className="text-muted mb-2 px-1 text-xs" data-testid="pantry-unavailable">
            {tPanel("pantryUnavailable")}
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pb-1">
          {body}
        </div>
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup
          start={
            choice.isOffline ? <NeedsConnection>{t("needsConnection")}</NeedsConnection> : null
          }
        >
          <ActionButton
            action="add"
            isDisabled={!choice.canAdd || isFailed || isEmpty}
            onPress={() => void choice.add()}
          >
            {tActions("add")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}

/** Adds the groceries of several of the household's Planned Meals at once. */
export default function AddPlannedMeals({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("groceries.plannedMeals");
  // A panel opened again as it closes keeps its content, which has just added its choice.
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening(opening + 1);
  }

  return (
    <Panel open={open} title={t("title")} onOpenChange={onOpenChange}>
      <AddPlannedMealsContent key={opening} onClose={() => onOpenChange(false)} />
    </Panel>
  );
}
