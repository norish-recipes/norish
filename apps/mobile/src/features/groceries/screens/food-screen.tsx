import React, { useEffect, useRef } from "react";
import { Card, CardRow } from "@/components/card";
import { PillButton } from "@/components/pill-button";
import { Sheet, SheetBody } from "@/components/sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { usePantryFoodDraft, usePantryQuery } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

/** A row's state and the one button that flips it: Remove while it holds, Add once it doesn't. */
function StateRow({
  on,
  label,
  offLabel,
  first,
  testID,
  onChange,
}: {
  on: boolean;
  label: string;
  offLabel: string;
  first?: boolean;
  testID: string;
  onChange: (on: boolean) => void;
}) {
  const intl = useIntl();

  return (
    <CardRow first={first} label={on ? label : offLabel}>
      <PillButton
        centred
        label={intl.formatMessage({ id: on ? "common.actions.remove" : "common.actions.add" })}
        testID={testID}
        tone={on ? "danger" : "default"}
        onPress={() => onChange(!on)}
      />
    </CardRow>
  );
}

/** A kept food: whether it stays in the Pantry and in groceries; Save applies both. */
export function FoodScreen() {
  const intl = useIntl();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items, isRead } = usePantryQuery();
  const item = items.find((candidate) => candidate.id === id) ?? null;
  const gone = !item && isRead;
  // Save closes the sheet itself; the cache then drops the food and must not close it again.
  const savingRef = useRef(false);

  // Closed once a housemate takes the food out.
  useEffect(() => {
    if (gone && !savingRef.current) router.back();
  }, [gone, router]);

  if (!item) {
    return (
      <Sheet name="pantry-food" title={intl.formatMessage({ id: "groceries.pantry.inYourPantry" })}>
        <SheetBody>
          <Skeleton className="h-14 rounded-[22px]" />
        </SheetBody>
      </Sheet>
    );
  }

  return (
    <FoodSheet
      item={item}
      onSaved={() => {
        savingRef.current = true;
        router.back();
      }}
    />
  );
}

function FoodSheet({ item, onSaved }: { item: PantryIngredientDto; onSaved: () => void }) {
  const intl = useIntl();
  const draft = usePantryFoodDraft(item, intl.locale);
  const text = (id: string) => intl.formatMessage({ id });

  return (
    <Sheet
      confirm={{
        label: text("common.actions.save"),
        disabled: !draft.dirty,
        onPress: () => {
          draft.save();
          onSaved();
        },
      }}
      name="pantry-food"
      title={ingredientDisplayName(item, intl.locale)}
    >
      <SheetBody>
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
            on={draft.inGroceries}
            testID="pantry-food-groceries"
            onChange={draft.setInGroceries}
          />
        </Card>
      </SheetBody>
    </Sheet>
  );
}
