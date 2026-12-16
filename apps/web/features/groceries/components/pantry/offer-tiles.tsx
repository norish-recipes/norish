"use client";

import type { PantryOffer, PickedFood } from "@norish/shared-react/groceries";

import { FoodTile, PANEL_TILES } from "./food-tile";

type Food = string | PickedFood;

/** The kept foods and catalogue matches of a typed name, as the Add panel's tiles. */
export function OfferTiles({
  offers,
  isAdded,
  onOpen,
  onToggle,
}: {
  offers: readonly PantryOffer[];
  isAdded: (food: Food) => boolean;
  onOpen: (food: Food, stepDetail?: string) => void;
  onToggle: (food: Food) => void;
}) {
  if (offers.length === 0) return null;

  return (
    <ul className={PANEL_TILES}>
      {offers.map(({ key, kind, food, ingredientId, icon, name, detail, stepDetail }) => {
        const stored = typeof food === "string" ? food : food.name;

        return (
          <FoodTile
            key={key}
            added={isAdded(food)}
            data-catalogue-food={kind === "match" ? stored : undefined}
            data-kept-food={kind === "kept" ? stored : undefined}
            detail={detail}
            icon={kind === "match" || !ingredientId ? { src: icon } : { ingredientId }}
            name={name}
            onOpen={() => onOpen(food, stepDetail)}
            onToggle={() => onToggle(food)}
          />
        );
      })}
    </ul>
  );
}
