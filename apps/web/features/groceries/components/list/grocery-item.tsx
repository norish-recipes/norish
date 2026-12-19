"use client";

import { memo } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { RoundCheckbox } from "@/components/round-checkbox";
import {
  storeCheckbox,
  storeColorStyle,
} from "@/features/groceries/components/stores/store-colors";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useTranslations } from "next-intl";

import type { GroceryDto, RecurringGroceryDto, StoreDto } from "@norish/shared/contracts";
import { lineOf } from "@norish/shared-react/groceries";
import { shownAmount } from "@norish/shared/lib/grocery-grouping";

import { GroceryPrice } from "./grocery-price";
import { RecurrencePill } from "./recurrence-pill";

interface GroceryItemProps {
  grocery: GroceryDto;
  store?: StoreDto | null;
  recurringGrocery?: RecurringGroceryDto | null;
  recipeName?: string | null;
  onToggle: (id: string, isDone: boolean) => void;
  onEdit: (grocery: GroceryDto) => void;
  onDelete: (id: string) => void;
  isFirst?: boolean;
  isLast?: boolean;
}

function GroceryItemComponent({
  grocery,
  store,
  recurringGrocery,
  recipeName,
  onToggle,
  onEdit,
  isFirst = false,
  isLast = false,
}: GroceryItemProps) {
  const roundedClass =
    isFirst && isLast ? "rounded-lg" : isFirst ? "rounded-t-lg" : isLast ? "rounded-b-lg" : "";
  const t = useTranslations("groceries.item");
  const { formatAmountUnit } = useUnitFormatter();

  const amountDisplay = formatAmountUnit(shownAmount(grocery), grocery.unit);

  return (
    <div
      className={`bg-surface flex min-h-12 items-center gap-3 px-4 py-3 sm:pl-10 ${roundedClass}`}
      data-grocery-name={grocery.name ?? ""}
      data-testid="grocery-row"
      // In the By Recipe view the row is the only thing that knows its Store,
      // so its checkbox takes that Store's colour from here; under a Store's
      // own heading this says what the section already says.
      style={store ? storeColorStyle(store.color) : undefined}
    >
      <RoundCheckbox
        {...storeCheckbox}
        delayChangeOnSelect
        aria-label={grocery.name || t("unnamedItem")}
        isSelected={grocery.isDone}
        size="lg"
        onChange={(checked) => onToggle(grocery.id, checked)}
      />

      {/* Shown on a phone too: in the shop, the picture is what finds the item on the shelf.
          Hiding Ingredient Icons in Device Preferences hides it. */}
      <IngredientIcon
        className={grocery.isDone ? "opacity-50" : ""}
        ingredientId={grocery.ingredientId ?? recurringGrocery?.ingredientId}
        size="row"
      />

      {/* Clickable content area. The name and the price centre on each other,
          so one line of name beside the price's two sits in the row's middle;
          the name wraps rather than give way to the price. */}
      <button
        className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 text-left sm:gap-4"
        type="button"
        onClick={() => onEdit(grocery)}
      >
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          {/* Main row: amount/unit + name */}
          <div className="flex w-full items-baseline gap-1.5">
            {/* Highlighted amount/unit */}
            {amountDisplay && (
              <span
                className={`shrink-0 font-medium ${grocery.isDone ? "text-muted" : "text-accent"}`}
              >
                {amountDisplay}
              </span>
            )}
            <span
              className={`min-w-0 text-base break-words ${
                grocery.isDone ? "text-muted line-through" : "text-foreground"
              }`}
            >
              {grocery.name || t("unnamedItem")}
            </span>
          </div>

          {/* Recipe name indicator */}
          {recipeName && !recurringGrocery && (
            <span className="text-muted mt-0.5 max-w-full truncate text-xs">{recipeName}</span>
          )}

          {/* Recurring pill underneath */}
          {recurringGrocery && (
            <RecurrencePill className="mt-0.5" recurringGrocery={recurringGrocery} />
          )}
        </span>
        <GroceryPrice line={lineOf(grocery)} />
      </button>
    </div>
  );
}

export const GroceryItem = memo(GroceryItemComponent);
