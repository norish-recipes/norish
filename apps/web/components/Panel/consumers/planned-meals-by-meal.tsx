"use client";

import { useState } from "react";
import {
  LineRow,
  LinesCard,
  OPENED_ROW_CLASS,
  RowChevron,
} from "@/components/Panel/consumers/grocery-lines";
import { RoundCheckbox } from "@/components/round-checkbox";
import { ServingsPopover } from "@/components/shared/servings-popover";
import { ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { Chip, Skeleton } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import type { MealGroceriesChoice, MealLine } from "@norish/shared-react/groceries";

/** One line of one meal, as adding one recipe draws it. */
function MealLineRow({ line, choice }: { line: MealLine; choice: MealGroceriesChoice }) {
  return (
    <LineRow
      amount={line.amount}
      ingredientId={line.ingredientId}
      isOnTheList={choice.isOnTheList(line)}
      lineId={line.id}
      name={line.name}
      stock={line.stock}
      ticked={choice.isTicked(line) ? "all" : "none"}
      unit={line.unit}
      onEdit={choice.edit}
      onKeep={choice.canKeep(line) ? () => choice.keep(line) : undefined}
      onToggle={() => choice.toggleLines([line])}
    />
  );
}

/** An opened meal: what it needs, and what of that is in the Pantry as a section of its own. */
function OpenedMeal({ mealId, choice }: { mealId: string; choice: MealGroceriesChoice }) {
  const t = useTranslations("groceries.panel");
  const { toBuy, inPantry, inPantryCount } = choice.linesOf(mealId);

  return (
    <div className={`border-border divide-border divide-y border-t ${OPENED_ROW_CLASS}`}>
      {toBuy.map((line) => (
        <MealLineRow key={line.id} choice={choice} line={line} />
      ))}
      {inPantry.length > 0 ? (
        <div className="p-3">
          <LinesCard
            className=""
            count={inPantryCount}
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
  meal: MealAhead;
  time: string;
  isUnreadable: boolean;
  choice: MealGroceriesChoice;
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

/** Add planned meals a meal at a time, each opening to its lines. */
export function ByMeal({
  meals,
  unreadable,
  timeOf,
  choice,
  onServings,
  onServingsChosen,
}: {
  meals: MealAhead[];
  /** The meals whose recipe can't be read. */
  unreadable: ReadonlySet<string>;
  /** A meal's day and slot, or its day and what is said instead. */
  timeOf: (meal: MealAhead, instead?: string) => string;
  choice: MealGroceriesChoice;
  onServings: (mealId: string, servings: number) => void;
  onServingsChosen: () => void;
}) {
  const t = useTranslations("groceries.plannedMeals");
  const { mealCount } = choice;

  return (
    <LinesCard
      count={mealCount}
      data-testid="meals-section"
      name={t("meals")}
      toggleAll={
        mealCount.total > 0 ? { isAll: choice.isEveryMeal, onPress: choice.toggleMeals } : undefined
      }
    >
      {meals.map((meal) => {
        const isUnreadable = unreadable.has(meal.id);

        return (
          <MealRow
            key={meal.id}
            choice={choice}
            isUnreadable={isUnreadable}
            meal={meal}
            time={timeOf(meal, isUnreadable ? t("unreadable") : undefined)}
            onServings={(servings) => onServings(meal.id, servings)}
            onServingsChosen={onServingsChosen}
          />
        );
      })}
    </LinesCard>
  );
}
