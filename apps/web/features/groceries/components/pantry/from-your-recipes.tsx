"use client";

import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { IconActionButton } from "@/components/shared/action-button";
import { ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { usePantrySuggestions } from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { shownSuggestions } from "@norish/shared/lib/pantry";

/**
 * "From your recipes": the foods the household's own recipes use most, each
 * with how many use it and one tap to keep it. It opens when the Pantry was
 * empty as the page loaded and is folded otherwise, and keeps whatever state
 * the reader leaves it in for the visit; nothing is stored. A food the
 * Pantry covers leaves at once, by the same coverage rule the server used.
 * In Add to pantry it is all there is to pick from before typing, so it never folds there.
 * Best-effort: absent offline, or when there is nothing to offer.
 */
export function FromYourRecipes({
  items,
  onKeep,
  alwaysOpen = false,
}: {
  items: readonly PantryIngredientDto[];
  onKeep: (food: PickedFood) => void;
  alwaysOpen?: boolean;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { suggestions: offered } = usePantrySuggestions(items);
  // Mounted once the Pantry has answered, so this is the Pantry on load.
  const [toggled, setOpen] = useState(items.length === 0);
  const open = alwaysOpen || toggled;
  const [showAll, setShowAll] = useState(false);
  const { shown, more } = shownSuggestions(offered, showAll);

  useIngredientIcons(open ? shown.map((food) => food.ingredientId) : []);

  if (offered.length === 0) return null;

  return (
    <section className="flex flex-col gap-2" data-testid="pantry-suggestions">
      {alwaysOpen ? (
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
          <p className="text-muted text-sm">{t("fromYourRecipesHint")}</p>
          <ul className="divide-border divide-y overflow-hidden rounded-lg">
            {shown.map((food) => {
              const name = ingredientDisplayName(food, locale);

              return (
                <li
                  key={food.ingredientId}
                  className="bg-surface flex min-h-12 items-center gap-3 px-4 py-2"
                  data-pantry-suggestion={food.name}
                >
                  <IngredientIcon ingredientId={food.ingredientId} />
                  <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                  <span className="text-muted shrink-0 text-xs">
                    {t("inRecipes", { count: food.recipeCount })}
                  </span>
                  <IconActionButton
                    action="add"
                    className="shrink-0"
                    label={t("addFood", { name })}
                    size="sm"
                    variant="tertiary"
                    onPress={() => onKeep(food)}
                  />
                </li>
              );
            })}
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
