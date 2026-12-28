"use client";

import { useState } from "react";
import { LineRow, LinesCard, OPENED_ROW_CLASS } from "@/components/Panel/consumers/grocery-lines";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { MealAhead } from "@norish/shared-react/calendar";
import type { MealGroceriesChoice, MealLine, PlannedFood } from "@norish/shared-react/groceries";
import { groceriesSections, useLineDraft } from "@norish/shared-react/groceries";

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
  onEdit: (lineId: string, text: string) => void;
}) {
  const { formatAmountUnit } = useUnitFormatter();
  const shown = formatAmountUnit(line.amount, line.unit);
  const { draft, write, submit } = useLineDraft(line.id, shown, onEdit);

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
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
    </div>
  );
}

function FoodLines({
  food,
  timeOf,
  choice,
}: {
  food: PlannedFood<MealAhead>;
  timeOf: (meal: MealAhead) => string;
  choice: MealGroceriesChoice;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [line] = food.lines;
  const isShared = food.lines.length > 1;

  if (!line) return null;

  return (
    <div data-testid="planned-food">
      <LineRow
        amount={food.amount}
        decimals={food.decimals}
        detail={
          <span className="text-muted flex w-full min-w-0 gap-1 text-sm">
            <span className="truncate">{food.mealNames[0]}</span>
            {food.moreMeals ? <span className="shrink-0">{food.moreMeals}</span> : null}
          </span>
        }
        expand={isShared ? { isOpen, onPress: () => setIsOpen(!isOpen) } : undefined}
        ingredientId={food.ingredientId}
        isOnTheList={choice.isOnTheList(line)}
        lineId={line.id}
        name={food.name}
        stock={line.stock}
        ticked={food.ticked}
        unit={food.unit}
        onEdit={choice.edit}
        onKeep={choice.canKeep(line) ? () => choice.keep(line) : undefined}
        onToggle={() => choice.toggleLines(food.lines)}
      />
      {isOpen && isShared ? (
        <div className={`border-border border-t ps-13 ${OPENED_ROW_CLASS}`}>
          <div className="divide-border divide-y">
            {food.uses.map(({ line: own, meal }) => (
              <MealAmount
                key={own.id}
                line={own}
                mealName={meal.name}
                time={timeOf(meal)}
                onEdit={choice.editAmount}
              />
            ))}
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
  const sections = groceriesSections(choice, meals);

  if (sections.length === 0) return <p className="text-muted px-1 py-3">{t("noIngredients")}</p>;

  return sections.map(({ key, foods, count, isAll, toggleAll }) => (
    <LinesCard
      key={key}
      count={count}
      data-testid={key === "toBuy" ? "to-buy-section" : "pantry-section"}
      name={t(key)}
      toggleAll={{ isAll, onPress: toggleAll }}
    >
      {foods.map((food) => (
        <FoodLines key={food.id} choice={choice} food={food} timeOf={timeOf} />
      ))}
    </LinesCard>
  ));
}
