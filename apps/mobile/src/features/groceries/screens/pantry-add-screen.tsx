import type { SheetSearchInput } from "@/components/sheet-search-field";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import React, { useEffect, useEffectEvent, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { Card, CardRow } from "@/components/card";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { SectionLabel } from "@/components/section-label";
import { Sheet, SheetScrollView } from "@/components/sheet";
import { SheetSearchField } from "@/components/sheet-search-field";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { successNotification } from "@/lib/haptics";
import { SPRING_FADE_IN, SPRING_FADE_OUT } from "@/lib/motion/layout";
import { TAB_ROUTES } from "@/lib/tab-routes";
import { useNavigation, useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { PantryAddStep, PickedFood } from "@norish/shared-react/groceries";
import { useSpellingRules } from "@norish/shared-react/config";
import {
  keptFood,
  usePantryAddScreen,
  usePantryQuery,
  usePantrySuggestions,
} from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { shownSuggestions } from "@norish/shared/lib/pantry";

import { FoodTile, FoodTiles } from "../components/food-tile";
import { FoodRowsSkeleton, ShowMore } from "../components/pantry-rows";
import { StockFields } from "../components/stock-fields";
import { ToAddList } from "../components/to-add-list";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { pantryAddStart, pantryEntry } from "../utils/pantry-add-requests";

/** A food on offer as its tile draws it. */
type Offer = {
  key: string;
  food: string | PickedFood;
  foodId: string | null;
  name: string;
  detail: string;
  /** What its entry step says under the name. */
  stepDetail?: string;
  testID: string;
};

/** Add to pantry: one text field over the "to add" list and the foods on offer. Nothing reaches the
 * Pantry until Add, which also adds a typed text as typed, resolved by the server. */
export function PantryAddScreen() {
  const intl = useIntl();
  const router = useRouter();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  const afterKeyboard = useAfterKeyboard();
  const rules = useSpellingRules();
  const stockText = usePantryStockText();
  const { items, isRead } = usePantryQuery();
  const [start] = useState(pantryAddStart.take);
  const adding = usePantryAddScreen(
    items,
    intl.locale,
    rules,
    start && !start.step ? start.food : null
  );
  const { field, list } = adding;
  const { draft, setDraft, typed, known } = field;
  const { matches, loading } = usePantryCatalogue(
    typed,
    intl.locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const fieldRef = useFocusOnMount<SheetSearchInput>(!start);
  const { suggestions: offered } = usePantrySuggestions(items);
  const [showAll, setShowAll] = useState(false);
  const [another, setAnother] = useState(false);
  const blank = draft.trim() === "";
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const addAnother = intl.formatMessage({ id: "groceries.panel.addAnother" });
  // Any typing folds Show more back, so a cleared field offers the first six again.
  const change = (value: string) => {
    setDraft(value);
    setShowAll(false);
  };

  const { shown, more } = shownSuggestions(isRead ? offered : [], showAll);
  const offers: Offer[] = blank
    ? shown.map((food) => ({
        key: food.ingredientId,
        food: { ingredientId: food.ingredientId, name: food.name, localeNames: food.localeNames },
        foodId: food.ingredientId,
        name: ingredientDisplayName(food, intl.locale),
        detail: intl.formatMessage(
          { id: "groceries.pantry.inRecipes" },
          { count: food.recipeCount }
        ),
        stepDetail: text("fromYourRecipes"),
        testID: `pantry-suggested-${food.ingredientId}`,
      }))
    : [
        ...known.map((food, index) => {
          const entry = food.entries[0]!;
          const { stock } = stockText.card(food);

          return {
            key: `kept:${food.key}`,
            food: keptFood(entry),
            foodId: entry.ingredientId || null,
            name: ingredientDisplayName(entry, intl.locale),
            detail: stock,
            stepDetail: stock,
            testID: `pantry-known-${index}`,
          };
        }),
        ...matches.map((food) => ({
          key: `match:${food.id}`,
          food: { ingredientId: food.id, name: food.name, localeNames: food.localeNames },
          foodId: food.id,
          name: ingredientDisplayName(food, intl.locale),
          detail: text("fromCatalogue"),
          testID: `pantry-match-${food.id}`,
        })),
      ];
  const rows = list.rows.filter((row) => row.status === "food");
  const foodIds = [
    ...offers.map((offer) => offer.foodId),
    ...rows.map((row) => (typeof row.food === "string" ? null : row.food.ingredientId)),
  ];

  useIngredientIcons(foodIds.filter((id): id is string => Boolean(id)));

  const open = (step: PantryAddStep, detail?: string) =>
    // Over the keyboard the second sheet would open lifted, and drop as the keyboard leaves.
    afterKeyboard(() => {
      pantryEntry.request({ step, detail, finish: (stock) => adding.finish(step, stock) });
      router.push(TAB_ROUTES.groceries.pantryEntry);
    });
  // UIKit presents one sheet at a time, so a food's step waits until this sheet is up.
  const openStart = useEffectEvent(() => {
    if (start?.step) open(adding.stepFor(start.food), text("fromYourRecipes"));
  });

  useEffect(() => {
    if (!start?.step) return;
    const stop = navigation.addListener("transitionEnd", () => {
      stop();
      openStart();
    });

    return stop;
  }, [navigation, start]);

  const add = () => {
    const saved = adding.add(matches);

    if (!saved) return;
    successNotification();
    if (another || saved.left) fieldRef.current?.focus();
    else router.back();
  };

  return (
    <Sheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.add" }),
        disabled: !adding.canAdd,
        onPress: add,
      }}
      name="pantry-add"
      title={text("add")}
    >
      <IngredientIconSlots rows={foodIds.map((foodId) => ({ foodId }))}>
        <SheetScrollView contentClassName="gap-3" testID="pantry-add-list">
          <SheetSearchField
            fieldRef={fieldRef}
            label={text("fieldPlaceholder")}
            maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
            testID="pantry-add-field"
            value={draft}
            // Taking nothing until the Pantry is read: a food added then could double one kept.
            onChange={isRead ? change : undefined}
            onSubmit={add}
          />
          {blank ? (
            <ToAddList
              rows={rows}
              onOpen={(row) => open(adding.rowStep(row))}
              onRemove={(row) => list.remove(row.key)}
            />
          ) : null}
          {blank && offers.length > 0 ? (
            <SectionLabel className="uppercase">{text("fromYourRecipes")}</SectionLabel>
          ) : null}
          {offers.length > 0 ? (
            <Animated.View entering={blank ? undefined : SPRING_FADE_IN}>
              <FoodTiles
                foods={offers}
                render={({ key, food, stepDetail, foodId, name, detail, testID }) => (
                  <FoodTile
                    key={key}
                    added={list.rowOf(food) !== undefined}
                    detail={detail}
                    ingredientId={foodId}
                    name={name}
                    testID={testID}
                    onOpen={() => open(adding.stepFor(food), stepDetail)}
                    onToggle={() => adding.toggle(food)}
                  />
                )}
              />
            </Animated.View>
          ) : loading && !blank ? (
            // Fades out over the matches fading in, one crossfade.
            <Animated.View exiting={SPRING_FADE_OUT}>
              <FoodRowsSkeleton rows={2} testID="pantry-add-searching" />
            </Animated.View>
          ) : null}
          {blank && more ? <ShowMore onPress={() => setShowAll(true)} /> : null}
          {blank ? null : <StockFields stock={field} onChange={field.setStock} />}
          {blank && rows.length === 0 ? null : (
            <Card>
              <CardRow first label={addAnother}>
                <Switch
                  accessibilityLabel={addAnother}
                  isSelected={another}
                  testID="pantry-add-another"
                  onSelectedChange={setAnother}
                />
              </CardRow>
            </Card>
          )}
        </SheetScrollView>
      </IngredientIconSlots>
    </Sheet>
  );
}
