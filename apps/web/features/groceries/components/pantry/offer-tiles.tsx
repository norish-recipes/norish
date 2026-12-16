"use client";

import type { ToAddFood } from "@norish/shared-react/groceries";
import type { PantryOffer } from "@norish/shared-react/ingredients";
import { foodName } from "@norish/shared/lib/ingredient-names";

import { FoodTile, PANEL_TILES } from "./food-tile";

/** The kept foods and catalogue matches of a typed name, and the name itself, as the Add panel's tiles; without
 * `onToggle` each is a choice, pressed while `isAdded`. */
export function OfferTiles({
  offers,
  isAdded,
  onOpen,
  onToggle,
}: {
  offers: readonly PantryOffer[];
  isAdded: (food: ToAddFood) => boolean;
  onOpen: (food: ToAddFood, stepDetail?: string) => void;
  onToggle?: (food: ToAddFood) => void;
}) {
  if (offers.length === 0) return null;

  return (
    <ul className={PANEL_TILES}>
      {offers.map(({ key, kind, food, ingredientId, icon, name, detail, stepDetail }) => {
        const stored = foodName(food);

        return (
          <FoodTile
            key={key}
            added={isAdded(food)}
            data-catalogue-food={kind === "match" ? stored : undefined}
            data-kept-food={kind === "kept" ? stored : undefined}
            data-typed-food={kind === "typed" ? stored : undefined}
            detail={detail}
            icon={kind === "match" || !ingredientId ? { src: icon } : { ingredientId }}
            name={name}
            onOpen={() => onOpen(food, stepDetail)}
            onToggle={onToggle && (() => onToggle(food))}
          />
        );
      })}
    </ul>
  );
}
