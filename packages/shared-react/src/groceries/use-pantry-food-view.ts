import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood, PantryStock } from "@norish/shared/lib/pantry";
import { isPantryEntryExpired } from "@norish/shared/lib/pantry";

import { useToday } from "../reader/use-today";
import { usePantryFoodDraft } from "./use-pantry-food-draft";

/** The food, one entry being edited, as it was seen then, or the restock of a run-out food;
 * `saves` where the panel opened on it, so its form saves at once. */
type View =
  | { kind: "food" }
  | { kind: "edit"; entry: PantryIngredientDto }
  | { kind: "restock"; saves: boolean };

/** What a kept food's panel shows in both apps: its draft, the entries it lists, and the step on
 * which one's fields are changed. It opens on the restock where `restocking`, whose form saves the
 * restock with the rest of the draft and closes the panel; Back from it leads to the food. */
export function usePantryFoodView(food: PantryFood, locale: string, restocking: boolean) {
  const first = food.entries[0]!;
  const draft = usePantryFoodDraft(first, locale, food.entries);
  const today = useToday();
  const [view, setView] = useState<View>(
    restocking ? { kind: "restock", saves: true } : { kind: "food" }
  );
  const toFood = () => setView({ kind: "food" });
  const restock = () => setView({ kind: "restock", saves: false });
  const edited =
    view.kind === "edit" &&
    food.entries.some((entry) => entry.id === view.entry.id && !entry.runOut)
      ? view.entry
      : null;
  const stepOf = (initial: PantryStock, hold: (stock: PantryStock) => void, saves = false) => ({
    initial,
    /** Its form's action is Save, after which the panel closes; else Done, back to the food. */
    saves,
    back: toFood,
    done: (stock: PantryStock) => {
      if (saves) {
        draft.saveRestock(stock);

        return;
      }
      hold(stock);
      toFood();
    },
  });

  return {
    draft,
    /** The fields being changed, shown in the food's place; `back` leads to it, as `done` does
     * unless the step `saves`. */
    step: edited
      ? stepOf(draft.asEdited(edited), (stock) => draft.setEdit(edited, stock))
      : view.kind === "restock"
        ? stepOf(draft.restock ?? { ...first, expiryDate: null }, draft.setRestock, view.saves)
        : null,
    /** The entries at home as the member has them now; `gone` is what using one up is called. */
    entries: first.runOut
      ? []
      : food.entries.map((entry) => {
          const shown = draft.asEdited(entry);

          return {
            entry: shown,
            used: draft.isUsed(entry.id),
            gone: isPantryEntryExpired(shown, today) ? ("thrownAway" as const) : ("used" as const),
            edit: () => setView({ kind: "edit", entry }),
            setUsed: (used: boolean) => draft.setUsed(entry, used),
          };
        }),
    /** The entry Save restocks the food with, beside what a housemate restocked meanwhile. */
    restocked: draft.restock && {
      entry: { ...first, ...draft.restock, runOut: false },
      edit: restock,
      undo: () => draft.setRestock(null),
    },
    /** The food ran out and nothing is held to restock it with. */
    runOut: first.runOut && !draft.restock,
    restock,
  };
}
