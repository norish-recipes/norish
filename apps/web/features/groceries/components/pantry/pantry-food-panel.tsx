"use client";

import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { useLastShown } from "@/hooks/use-last-shown";
import { useLocale } from "next-intl";

import type { PantryFood } from "@norish/shared/lib/pantry";
import { usePantryFoodView } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { FoodView } from "./food-view";
import { StockForm } from "./stock-form";

/** A kept food: its entries, whether it stays in the Pantry and in groceries; Save applies all. */
export function PantryFoodPanel({
  food,
  open,
  restock = false,
  onClose,
}: {
  food: PantryFood | null;
  open: boolean;
  /** Opens on restocking a run-out food. */
  restock?: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  // The last food stays on screen while the panel slides away, or after Save takes it out.
  const shown = useLastShown(food);
  // Each opening is a fresh draft, though the content outlives the slide-away.
  const [opening, setOpening] = useState({ open, count: 0 });

  if (open !== opening.open) setOpening({ open, count: opening.count + (open ? 1 : 0) });

  return (
    <Panel
      open={open}
      title={shown ? ingredientDisplayName(shown.entries[0]!, locale) : undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {shown ? (
        <PantryFoodContent
          key={opening.count}
          food={shown}
          locale={locale}
          restock={restock}
          onClose={onClose}
        />
      ) : null}
    </Panel>
  );
}

function PantryFoodContent({
  food,
  locale,
  restock,
  onClose,
}: {
  food: PantryFood;
  locale: string;
  restock: boolean;
  onClose: () => void;
}) {
  const view = usePantryFoodView(food, locale, restock);
  const { step } = view;

  return step ? (
    <StockForm
      initial={step.initial}
      saves={step.saves}
      onCancel={step.back}
      onDone={(stock) => {
        step.done(stock);
        if (step.saves) onClose();
      }}
    />
  ) : (
    <FoodView food={food} view={view} onClose={onClose} />
  );
}
