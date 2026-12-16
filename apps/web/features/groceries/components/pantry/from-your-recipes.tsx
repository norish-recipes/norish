"use client";

import { useState } from "react";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { usePantrySuggestions } from "@norish/shared-react/groceries";
import { pantryOffers, useIngredientIcons } from "@norish/shared-react/ingredients";
import { shownSuggestions } from "@norish/shared/lib/pantry";

import { FoodTile, PANEL_TILES } from "./food-tile";

/** The foods the household's own recipes use most, as tiles. Under the Pantry's grid it starts
 * folded unless the Pantry was empty on load; in the Add panel it never folds. Absent offline. */
export function FromYourRecipes({
  items,
  onOpen,
  onToggle,
  isAdded,
  inPanel = false,
}: {
  items: readonly PantryIngredientDto[];
  onOpen: (food: PickedFood) => void;
  onToggle: (food: PickedFood) => void;
  isAdded: (food: PickedFood) => boolean;
  inPanel?: boolean;
}) {
  const t = useTranslations("groceries.pantry");
  const words = usePantryOfferWords();
  const { suggestions: offered } = usePantrySuggestions(items);
  // Mounted once the Pantry has answered, so this is the Pantry on load.
  const [toggled, setOpen] = useState(items.length === 0);
  const open = inPanel || toggled;
  const [showAll, setShowAll] = useState(false);
  const { shown, more } = shownSuggestions(offered, showAll);
  const offers = pantryOffers({ suggestions: shown }, words);

  useIngredientIcons(open ? shown.map((food) => food.ingredientId) : []);

  if (offered.length === 0) return null;

  return (
    <section className="flex flex-col gap-2" data-testid="pantry-suggestions">
      {inPanel ? (
        <h2 className="text-muted text-xs font-semibold tracking-wide uppercase">
          {t("fromYourRecipes")}
        </h2>
      ) : (
        <button
          aria-expanded={open}
          className="text-muted hover:text-foreground flex w-fit cursor-[var(--cursor-interactive)] items-center gap-1 text-xs font-semibold tracking-wide uppercase"
          type="button"
          onClick={() => setOpen(!open)}
        >
          <ChevronRightIcon className={`size-4 transition-transform ${open ? "rotate-90" : ""}`} />
          {t("fromYourRecipes")}
        </button>
      )}
      {open ? (
        <>
          {inPanel ? null : <p className="text-muted text-sm">{t("fromYourRecipesHint")}</p>}
          <ul
            className={
              inPanel ? PANEL_TILES : "grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6"
            }
          >
            {offers.map(({ key, food, name, detail }) =>
              typeof food === "string" ? null : (
                <FoodTile
                  key={key}
                  added={isAdded(food)}
                  inPanel={inPanel}
                  data-pantry-suggestion={food.name}
                  detail={detail}
                  icon={{ ingredientId: food.ingredientId }}
                  name={name}
                  onOpen={() => onOpen(food)}
                  onToggle={() => onToggle(food)}
                />
              )
            )}
          </ul>
          {more ? (
            <Button className="w-fit" size="sm" variant="tertiary" onPress={() => setShowAll(true)}>
              {t("showMore")}
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
