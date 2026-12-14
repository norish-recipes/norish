import type { SheetSearchInput } from "@/components/sheet-search-field";
import React, { useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { Card, CardRow } from "@/components/card";
import { IngredientIconSlots } from "@/components/ingredient-icon";
import { SectionLabel } from "@/components/section-label";
import { Sheet, SheetList } from "@/components/sheet";
import { SheetSearchField } from "@/components/sheet-search-field";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { SPRING_FADE_IN, SPRING_FADE_OUT } from "@/lib/motion/layout";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import type { PickedFood } from "@norish/shared-react/groceries";
import { useSpellingRules } from "@norish/shared-react/config";
import { usePantryQuery, usePantrySuggestions } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { pantryFoods } from "@norish/shared/lib/pantry";

import { PantryAddRowView } from "../components/pantry-add-row";
import { FoodRowsSkeleton, ShowMore } from "../components/pantry-rows";
import { StockFields } from "../components/stock-fields";
import { useKeepingField } from "../hooks/use-keeping-field";
import { pantryAddList } from "../utils/pantry-add-rows";

/** Add to pantry: one text field, with amount, unit and date below it filled in from the text. Add
 * keeps the text as typed, resolved by the server; a found food's + keeps that food. */
export function PantryAddScreen() {
  const intl = useIntl();
  const router = useRouter();
  const rules = useSpellingRules();
  const { items, isRead } = usePantryQuery();
  const field = useKeepingField(items, intl.locale, rules);
  const { draft, setDraft, typed, canAdd } = field;
  const { matches, loading } = usePantryCatalogue(
    typed,
    intl.locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const fieldRef = useFocusOnMount<SheetSearchInput>();
  const { suggestions: offered } = usePantrySuggestions(items);
  const [showAll, setShowAll] = useState(false);
  const [another, setAnother] = useState(false);
  const blank = draft.trim() === "";
  const named = new Set(field.named);
  const known = pantryFoods(items, intl.locale, rules).filter((food) =>
    food.entries.some((entry) => named.has(entry))
  );
  const { rows, fromYourRecipes, more } = pantryAddList(
    { blank, isRead, offered, showAll, known, matches },
    intl.locale
  );
  const label = intl.formatMessage({ id: "groceries.pantry.fieldPlaceholder" });
  const addAnother = intl.formatMessage({ id: "groceries.panel.addAnother" });
  // Any typing folds Show more back, so a cleared field offers the first six again.
  const change = (text: string) => {
    setDraft(text);
    setShowAll(false);
  };

  useIngredientIcons(rows.flatMap((row) => (row.foodId ? [row.foodId] : [])));

  const add = (food: string | PickedFood) => {
    if (field.keep(food, matches) && !another) router.back();
  };
  const addTyped = () => {
    if (canAdd) add(typed);
  };

  return (
    <Sheet
      confirm={
        blank
          ? undefined
          : {
              label: intl.formatMessage({ id: "common.actions.add" }),
              disabled: !canAdd,
              onPress: addTyped,
            }
      }
      name="pantry-add"
      title={intl.formatMessage({ id: "groceries.pantry.add" })}
    >
      <IngredientIconSlots rows={rows}>
        <SheetList
          ListEmptyComponent={
            loading ? (
              // Fades out over the matches fading in, one crossfade.
              <Animated.View exiting={SPRING_FADE_OUT}>
                <FoodRowsSkeleton rows={3} testID="pantry-add-searching" />
              </Animated.View>
            ) : undefined
          }
          ListFooterComponent={
            blank ? (
              more ? (
                <ShowMore onPress={() => setShowAll(true)} />
              ) : undefined
            ) : (
              <View className="gap-3 pt-3">
                <StockFields stock={field} onChange={field.setStock} />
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
              </View>
            )
          }
          ListHeaderComponent={
            <View className="pb-3">
              <SheetSearchField
                fieldRef={fieldRef}
                label={label}
                maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
                testID="pantry-add-field"
                value={draft}
                // Taking nothing until the Pantry is read: a food added then could double one kept.
                onChange={isRead ? change : undefined}
                onSubmit={addTyped}
              />
              {fromYourRecipes ? (
                <SectionLabel className="pt-3">
                  {intl.formatMessage({ id: "groceries.pantry.fromYourRecipes" })}
                </SectionLabel>
              ) : null}
            </View>
          }
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) => (
            <Animated.View entering={blank ? undefined : SPRING_FADE_IN}>
              <PantryAddRowView row={item} onKeep={fromYourRecipes ? field.keepPlain : add} />
            </Animated.View>
          )}
          testID="pantry-add-list"
        />
      </IngredientIconSlots>
    </Sheet>
  );
}
