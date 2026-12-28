"use client";

import { useState } from "react";
import { LineRow, LinesCard, OPENED_ROW_CLASS } from "@/components/Panel/consumers/grocery-lines";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import type { FoodRow, MealGroceriesChoice, MealLine } from "@norish/shared-react/groceries";
import { isLineEdited } from "@norish/shared/lib/grocery-lines";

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
    if (isLineEdited(draft, shown)) onEdit(draft);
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
  meals: Map<string, MealAhead>;
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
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
        <div className={`border-border border-t ps-13 ${OPENED_ROW_CLASS}`}>
          <div className="divide-border divide-y">
            {food.lines.map((own) => {
              const meal = meals.get(own.mealId);

              return meal ? (
                <MealAmount
                  key={own.id}
                  line={own}
                  mealName={meal.name}
                  time={timeOf(meal)}
                  onEdit={(text) => choice.editAmount(own, text)}
                />
              ) : null;
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Add planned meals a food at a time, over every meal that uses it. */
export function ByGroceries({
  meals,
  timeOf,
  choice,
}: {
  meals: MealAhead[];
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
}) {
  const t = useTranslations("groceries.panel");
  const mealOf = new Map(meals.map((meal) => [meal.id, meal]));
  const sections = [
    { ...choice.toBuy, name: t("toBuy"), testId: "to-buy-section" },
    { ...choice.inPantry, name: t("inPantry"), testId: "pantry-section" },
  ].filter((section) => section.foods.length > 0);

  if (sections.length === 0) return <p className="text-muted px-1 py-3">{t("noIngredients")}</p>;

  return sections.map(({ foods, count, isAll, toggleAll, name, testId }) => (
    <LinesCard
      key={testId}
      count={count}
      data-testid={testId}
      name={name}
      toggleAll={{ isAll, onPress: toggleAll }}
    >
      {foods.map((food) => (
        <FoodLines key={food.id} choice={choice} food={food} meals={mealOf} timeOf={timeOf} />
      ))}
    </LinesCard>
  ));
}
