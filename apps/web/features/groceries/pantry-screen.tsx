"use client";

import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/16/solid";
import {
  ArchiveBoxIcon,
  MagnifyingGlassIcon as MagnifyingGlassOutlineIcon,
} from "@heroicons/react/24/outline";
import { Button, InputGroup, Skeleton, TextField } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import { useSpellingRules } from "@norish/shared-react/config";
import {
  useGroceriesUiStore,
  useOnTheList,
  usePantryField,
  usePantryQuery,
  usePutOnTheList,
} from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { pantryFoods, searchPantry } from "@norish/shared/lib/pantry";

import { AddToPantryPanel } from "./components/pantry/add-to-pantry-panel";
import { FromYourRecipes } from "./components/pantry/from-your-recipes";
import { PantryCard } from "./components/pantry/pantry-card";
import { PantryFoodPanel } from "./components/pantry/pantry-food-panel";

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

/**
 * The Pantry's screen: a card for each food the household keeps, in the order both apps list them.
 * The field only narrows them; Add to pantry adds. A card opens its food's panel. Below, "From your
 * recipes" offers what the household's recipes use most.
 */
export function PantryScreen() {
  const t = useTranslations("groceries.pantry");
  const tStatus = useTranslations("common.status");
  const locale = useLocale();
  const rules = useSpellingRules();
  const { items, isLoading, isUnavailable } = usePantryQuery();
  const onTheList = useOnTheList(items);

  useIngredientIcons(items.map((item) => item.ingredientId));
  const { put: putOnTheList } = usePutOnTheList(locale);
  const { keepPlain } = usePantryField(items, locale, rules);
  const adding = useGroceriesUiStore((state) => state.addPantryPanelOpen);
  const setAdding = useGroceriesUiStore((state) => state.setAddPantryPanelOpen);
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<{ key: string; restock: boolean } | null>(null);
  const openFood = pantryFoods(items, locale, rules).find((food) => food.key === opened?.key);

  // A housemate removing the open food closes its panel, as it does on the iPhone.
  if (opened !== null && !openFood) setOpened(null);

  if (isUnavailable) {
    return (
      <p className="text-muted py-6 text-center" data-testid="pantry-unavailable">
        {t("unavailable")}
      </p>
    );
  }

  const kept = pantryFoods(searchPantry(items, search, locale, rules), locale, rules);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <TextField
            aria-label={t("findPlaceholder")}
            className="min-w-0 flex-1"
            value={search}
            onChange={setSearch}
          >
            {/* Shaped as the dashboard's search field is. */}
            <InputGroup className="h-12">
              <InputGroup.Prefix className="pl-4">
                <MagnifyingGlassIcon aria-hidden className="text-muted size-5" />
              </InputGroup.Prefix>
              <InputGroup.Input
                data-testid="pantry-search"
                placeholder={t("findPlaceholder")}
                style={FIELD_STYLE}
              />
            </InputGroup>
          </TextField>
          {/* While the Pantry loads, it is drawn but takes nothing: a food added then could double
              one already kept. A phone has the floating pill instead. */}
          <Button
            className="h-12 shrink-0 max-md:hidden"
            data-testid="add-to-pantry"
            isDisabled={isLoading}
            variant="primary"
            onPress={() => setAdding(true)}
          >
            <PlusIcon className="size-4" />
            {t("add")}
          </Button>
        </div>

        {isLoading ? (
          <div className={GRID} data-testid="pantry-loading">
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className="bg-surface flex min-h-40 flex-col gap-2 rounded-3xl p-4">
                <Skeleton className="size-8 rounded-full" />
                <Skeleton className="mt-2 h-4 w-24 rounded-md" />
                <Skeleton className="h-3 w-12 rounded-md" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="bg-surface overflow-hidden rounded-lg">
            <EmptyState
              data-testid="pantry-empty"
              icon={ArchiveBoxIcon}
              title={t("empty")}
              variant="cell"
            />
          </div>
        ) : kept.length === 0 ? (
          <div className="bg-surface overflow-hidden rounded-lg">
            <EmptyState
              data-testid="pantry-no-match"
              icon={MagnifyingGlassOutlineIcon}
              title={tStatus("noResults")}
              variant="cell"
            />
          </div>
        ) : (
          <ul className={GRID} data-testid="pantry-ingredients">
            {kept.map((food) => (
              <PantryCard
                key={food.key}
                food={food}
                onList={food.entries.some((entry) => onTheList.includes(entry.id))}
                onOpen={() => setOpened({ key: food.key, restock: false })}
                onPut={() => putOnTheList(food.entries[0]!)}
                onRestock={() => setOpened({ key: food.key, restock: true })}
              />
            ))}
          </ul>
        )}
      </div>

      {isLoading ? null : <FromYourRecipes items={items} onKeep={keepPlain} />}

      <PantryFoodPanel
        food={openFood ?? null}
        open={opened !== null}
        restock={opened?.restock}
        onClose={() => setOpened(null)}
      />
      <AddToPantryPanel items={items} open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
