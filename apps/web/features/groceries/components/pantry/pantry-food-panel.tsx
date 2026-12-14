"use client";

import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { useLastShown } from "@/hooks/use-last-shown";
import { useLocale } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { usePantryFoodDraft } from "@norish/shared-react/groceries";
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

/** What the content shows: the food, one entry being edited, as it was seen then, or the restock
 * of a run-out food. */
type View = { kind: "food" } | { kind: "edit"; entry: PantryIngredientDto } | { kind: "restock" };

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
  const first = food.entries[0]!;
  const draft = usePantryFoodDraft(first, locale, food.entries);
  const [view, setView] = useState<View>(restock ? { kind: "restock" } : { kind: "food" });
  const toFood = () => setView({ kind: "food" });

  if (view.kind === "edit" && food.entries.some((entry) => entry.id === view.entry.id)) {
    return (
      <StockForm
        initial={draft.asEdited(view.entry)}
        onCancel={toFood}
        onDone={(stock) => {
          draft.setEdit(view.entry, stock);
          toFood();
        }}
      />
    );
  }

  // A housemate restocking the food meanwhile leaves nothing to restock.
  if (view.kind === "restock" && first.runOut) {
    return (
      <StockForm
        initial={draft.restock ?? { ...first, expiryDate: null }}
        onCancel={toFood}
        onDone={(stock) => {
          draft.setRestock(stock);
          toFood();
        }}
      />
    );
  }

  return (
    <FoodView
      draft={draft}
      food={food}
      onClose={onClose}
      onEdit={(entry) => setView({ kind: "edit", entry })}
      onRestock={() => setView({ kind: "restock" })}
    />
  );
}
