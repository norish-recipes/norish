"use client";

import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { useAddToPantry } from "@/features/groceries/hooks/use-add-to-pantry";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/16/solid";
import {
  ArchiveBoxIcon,
  MagnifyingGlassIcon as MagnifyingGlassOutlineIcon,
} from "@heroicons/react/24/outline";
import { Button, InputGroup, Skeleton, TextField } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import type { PantryAddStart } from "@norish/shared-react/groceries";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import {
  useOpenPantryFood,
  usePantryFoods,
  usePantryQuery,
  usePutOnTheList,
} from "@norish/shared-react/groceries";
import { useIngredientIcons } from "@norish/shared-react/ingredients";
import { markHousehold } from "@norish/shared-react/offline";
import { opensPantryFood } from "@norish/shared/lib/pantry";
import { cssFloatingDockContentClearance } from "@norish/web/config/css-tokens";

import { AddToPantryPanel } from "./components/pantry/add-to-pantry-panel";
import { FromYourRecipes } from "./components/pantry/from-your-recipes";
import { PantryCard } from "./components/pantry/pantry-card";
import { PantryFoodPanel } from "./components/pantry/pantry-food-panel";

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

/** The Pantry's screen: a card for each food the household keeps, which opens it. The field only
 * narrows them; Add to pantry adds. */
export function PantryScreen() {
  const t = useTranslations("groceries.pantry");
  const tStatus = useTranslations("common.status");
  const locale = useLocale();
  const rules = useSpellingRules();
  const { items, isLoading, isUnavailable } = usePantryQuery();

  useIngredientIcons(items.map((item) => item.ingredientId));
  const { put: putOnTheList } = usePutOnTheList(locale);
  const queryClient = useQueryClient();
  const adding = useAddToPantry();
  const [start, setStart] = useState<PantryAddStart | null>(null);
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<{ entryId: string; restock: boolean } | null>(null);
  const { foods, found, isOnTheList } = usePantryFoods(items, search, locale);
  const openFood = useOpenPantryFood(foods, opened?.entryId ?? null);

  // A housemate removing the open food closes its panel, as it does on the iPhone.
  if (opened !== null && !openFood) setOpened(null);

  if (isUnavailable) {
    return (
      <p className="text-muted py-6 text-center" data-testid="pantry-unavailable">
        {t("unavailable")}
      </p>
    );
  }

  const open = (food: PantryFood, restock: boolean) =>
    setOpened({ entryId: food.entries[0]!.id, restock });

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
          {/* A phone has the floating pill instead. */}
          <Button
            className="h-12 shrink-0 max-md:hidden"
            data-testid="add-to-pantry"
            isDisabled={adding.isDisabled}
            variant="primary"
            onPress={() => adding.setOpen(true)}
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
        ) : found.length === 0 ? (
          <div className="bg-surface overflow-hidden rounded-lg">
            <EmptyState
              data-testid="pantry-no-match"
              icon={MagnifyingGlassOutlineIcon}
              title={tStatus("noResults")}
              variant="cell"
            />
          </div>
        ) : (
          <ul className={GRID}>
            {found.map((food) => (
              <PantryCard
                key={food.key}
                food={food}
                onList={isOnTheList(food)}
                onOpen={opensPantryFood(food, rules) ? () => open(food, false) : undefined}
                onPut={() => putOnTheList(food.entries[0]!)}
                onRestock={() => open(food, true)}
              />
            ))}
          </ul>
        )}
      </div>

      {isLoading ? null : (
        // A tile opens Add to pantry: its + with the food on the list, a tap at the food's step.
        <FromYourRecipes
          isAdded={() => false}
          items={items}
          onOpen={(food) => {
            setStart({ food, step: true, ...markHousehold(queryClient) });
            adding.setOpen(true);
          }}
          onToggle={(food) => {
            setStart({ food, step: false, ...markHousehold(queryClient) });
            adding.setOpen(true);
          }}
        />
      )}

      {/* The shell clears the phone's nav; this clears the add pill floating above it. */}
      <div
        aria-hidden
        className="shrink-0 md:hidden"
        style={{ height: cssFloatingDockContentClearance }}
      />

      <PantryFoodPanel
        food={openFood}
        open={opened !== null}
        restock={opened?.restock}
        onClose={() => setOpened(null)}
      />
      <AddToPantryPanel
        items={items}
        open={adding.isOpen}
        start={start}
        onClose={() => {
          adding.setOpen(false);
          setStart(null);
        }}
      />
    </div>
  );
}
