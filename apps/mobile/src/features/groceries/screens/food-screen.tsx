import React, { useEffect, useRef } from "react";
import { Card, CardRow } from "@/components/card";
import { PillButton } from "@/components/pill-button";
import { FitSheet } from "@/components/sheet";
import { useText } from "@/lib/i18n/use-text";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { usePantryFoodDraft, usePantryQuery } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryFoods } from "@norish/shared/lib/pantry";

/** A row's state and the one button that flips it: Remove while it holds, Add once it doesn't. */
function StateRow({
  on,
  label,
  offLabel,
  first,
  disabled,
  testID,
  onChange,
}: {
  on: boolean;
  label: string;
  offLabel: string;
  first?: boolean;
  disabled?: boolean;
  testID: string;
  onChange: (on: boolean) => void;
}) {
  const text = useText();

  return (
    <CardRow first={first} label={on ? label : offLabel}>
      <PillButton
        centred
        className="min-w-24"
        disabled={disabled}
        label={text(on ? "common.actions.remove" : "common.actions.add")}
        testID={testID}
        tone={on ? "danger" : "default"}
        onPress={() => onChange(!on)}
      />
    </CardRow>
  );
}

/** A kept food: whether it stays in the Pantry and in groceries; Save applies both. */
export function FoodScreen() {
  const text = useText();
  const router = useRouter();
  const { locale } = useIntl();
  const rules = useSpellingRules();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items, isRead } = usePantryQuery();
  const ofId = (entry: PantryIngredientDto) => entry.id === id;
  const entries = pantryFoods(items, locale, rules).find((food) =>
    food.entries.some(ofId)
  )?.entries;
  const item = entries?.find(ofId);
  const gone = !item && isRead;
  // Save closes the sheet itself; the cache then drops the food and must not close it again.
  const savingRef = useRef(false);

  // Closed once a housemate takes the food out.
  useEffect(() => {
    if (gone && !savingRef.current) router.back();
  }, [gone, router]);

  if (!entries || !item) {
    return (
      <FitSheet name="pantry-food" title={text("groceries.pantry.inYourPantry")}>
        <Skeleton className="h-14 rounded-[22px]" />
      </FitSheet>
    );
  }

  return (
    <FoodSheet
      entries={entries}
      item={item}
      onSave={(save) => {
        if (savingRef.current) return;
        savingRef.current = true;
        save();
        router.back();
      }}
    />
  );
}

function FoodSheet({
  item,
  entries,
  onSave,
}: {
  item: PantryIngredientDto;
  /** Every entry of its food: Save takes them all out. */
  entries: readonly PantryIngredientDto[];
  onSave: (save: () => void) => void;
}) {
  const { locale } = useIntl();
  const text = useText();
  const draft = usePantryFoodDraft(item, locale, entries);

  return (
    <FitSheet
      confirm={{
        label: text("common.actions.save"),
        disabled: !draft.dirty,
        onPress: () => onSave(draft.save),
      }}
      name="pantry-food"
      title={ingredientDisplayName(item, locale)}
    >
      <Card>
        <StateRow
          first
          label={text("groceries.pantry.inYourPantry")}
          offLabel={text("groceries.pantry.notInYourPantry")}
          on={draft.keep}
          testID="pantry-food-keep"
          onChange={draft.setKeep}
        />
        <StateRow
          label={text("groceries.pantry.onTheList")}
          offLabel={text("groceries.pantry.notInGroceries")}
          disabled={!draft.groceriesKnown}
          on={draft.inGroceries}
          testID="pantry-food-groceries"
          onChange={draft.setInGroceries}
        />
      </Card>
    </FitSheet>
  );
}
