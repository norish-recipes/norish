import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Text } from "react-native";
import { Card } from "@/components/card";
import { PillButton } from "@/components/pill-button";
import { FitSheet, Sheet, SheetBody } from "@/components/sheet";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useText } from "@/lib/i18n/use-text";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Skeleton } from "heroui-native";
import { useIntl } from "react-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood, PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import { usePantryFoodView, usePantryQuery } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount, pantryFoods, pantryStock } from "@norish/shared/lib/pantry";

import { StackingRow } from "../components/stacking-row";
import { StockFields } from "../components/stock-fields";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";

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
    <StackingRow first={first} label={on ? label : offLabel}>
      <PillButton
        centred
        className="min-w-24"
        disabled={disabled}
        label={text(on ? "common.actions.remove" : "common.actions.add")}
        testID={testID}
        tone={on ? "danger" : "default"}
        onPress={() => onChange(!on)}
      />
    </StackingRow>
  );
}

/** An entry's amount with its date, or with `gone` what Save does with it, and its button. */
function EntryRow({
  entry,
  index,
  gone,
  action,
  onEdit,
  onPress,
}: {
  entry: PantryIngredientDto;
  index: number;
  gone?: string;
  /** The button's label. */
  action: string;
  onEdit?: () => void;
  onPress: () => void;
}) {
  const { entry: textOf, spoken } = usePantryStockText();
  const { amount, expiry, name } = textOf(entry);

  return (
    <StackingRow
      after={
        <PillButton
          centred
          accessibilityLabel={spoken(action, name)}
          className="mr-3 min-w-20"
          label={action}
          testID={`pantry-entry-action-${index}`}
          onPress={onPress}
        />
      }
      first={index === 0}
      label={
        <>
          {amount ? `${amount}\n` : null}
          <Text className={`text-sm ${gone ? "text-muted" : EXPIRY_TONE_CLASS[expiry.tone]}`}>
            {gone ?? expiry.text}
          </Text>
        </>
      }
      testID={`pantry-entry-${index}`}
      onPress={onEdit}
    />
  );
}

/** A kept food: its entries, whether it stays in the Pantry and in groceries; Save applies all. */
export function FoodScreen() {
  const text = useText();
  const router = useRouter();
  const { locale } = useIntl();
  const rules = useSpellingRules();
  const { id, restock } = useLocalSearchParams<{ id: string; restock?: string }>();
  const { items, isRead } = usePantryQuery();
  const foods = pantryFoods(items, locale, rules);
  // The food stays the open one once the entry tapped is gone from it, by its key.
  const [key, setKey] = useState<string | null>(null);
  const food = foods.find(
    (candidate) => candidate.key === key || candidate.entries.some((entry) => entry.id === id)
  );
  const gone = !food && isRead;
  // Save closes the sheet itself; the cache then drops the food and must not close it again.
  const savingRef = useRef(false);

  if (food && food.key !== key) setKey(food.key);

  // Closed once a housemate takes the food out.
  useEffect(() => {
    if (gone && !savingRef.current) router.back();
  }, [gone, router]);

  if (!food) {
    return (
      <FitSheet name="pantry-food" title={text("groceries.pantry.inYourPantry")}>
        <Skeleton className="h-14 rounded-[22px]" />
      </FitSheet>
    );
  }

  return (
    <FoodSheet
      food={food}
      restocking={restock !== undefined}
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
  food,
  restocking,
  onSave,
}: {
  food: PantryFood;
  /** Opens on restocking a run-out food. */
  restocking: boolean;
  onSave: (save: () => void) => void;
}) {
  const { locale } = useIntl();
  const text = useText();
  const view = usePantryFoodView(food, locale, restocking);
  const { draft, step } = view;
  const name = ingredientDisplayName(food.entries[0]!, locale);
  const stepOpen = step !== null;
  const [stepShown, setStepShown] = useState(stepOpen);
  const afterKeyboard = useAfterKeyboard();
  const showFood = useEffectEvent(() => afterKeyboard(() => setStepShown(false)));

  if (stepOpen && !stepShown) setStepShown(true);

  // The form's fields hold the keyboard; the food shows once it is down, however the form was left.
  useEffect(() => {
    if (!stepOpen) showFood();
  }, [stepOpen]);

  if (stepShown) {
    return (
      <StockStep
        initial={step?.initial ?? food.entries[0]!}
        title={name}
        onBack={() => step?.back()}
        onDone={(stock) => step?.done(stock)}
      />
    );
  }

  return (
    <FitSheet
      confirm={{
        label: text("common.actions.save"),
        disabled: !draft.dirty,
        onPress: () => onSave(draft.save),
      }}
      name="pantry-food"
      title={name}
    >
      <FoodEntries food={food} view={view} />
      {draft.runsOut ? (
        <Text className="text-muted px-4 text-[13px]" testID="pantry-food-runs-out">
          {text("groceries.pantry.savingRunsOut", { name })}
        </Text>
      ) : null}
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

/** The food's entries, or that it ran out with Restock. */
function FoodEntries({
  food,
  view: { entries, restocked, runOut, restock },
}: {
  food: PantryFood;
  view: ReturnType<typeof usePantryFoodView>;
}) {
  const text = useText();
  const { amount } = usePantryStockText().entry(food.entries[0]!);

  if (runOut) {
    return (
      <Card>
        <StackingRow
          first
          hint={amount ? text("groceries.pantry.lastHad", { amount }) : undefined}
          label={text("groceries.pantry.runOut")}
        >
          <PillButton
            centred
            className="min-w-24"
            label={text("groceries.pantry.restock")}
            testID="pantry-food-restock"
            tone="accent"
            onPress={restock}
          />
        </StackingRow>
      </Card>
    );
  }

  return (
    <Card>
      {entries.map(({ entry, used, gone, edit, setUsed }, index) => {
        const goneWord = text(`groceries.pantry.${gone}`);

        return (
          <EntryRow
            key={entry.id}
            action={used ? text("groceries.pantry.undo") : goneWord}
            entry={entry}
            gone={used ? goneWord : undefined}
            index={index}
            onEdit={used ? undefined : edit}
            onPress={() => setUsed(!used)}
          />
        );
      })}
      {restocked ? (
        <EntryRow
          action={text("groceries.pantry.undo")}
          entry={restocked.entry}
          index={entries.length}
          onEdit={restocked.edit}
          onPress={restocked.undo}
        />
      ) : null}
    </Card>
  );
}

/** An entry's three fields with Back and Done: both lead back to the food, whose Save applies. */
function StockStep({
  initial,
  title,
  onBack,
  onDone,
}: {
  initial: PantryStock;
  title: string;
  onBack: () => void;
  onDone: (stock: PantryStock) => void;
}) {
  const text = useText();
  const [stock, setStock] = useState(() => pantryStock(initial));

  return (
    <Sheet
      back
      confirm={{
        label: text("common.actions.done"),
        disabled: !isHoldablePantryAmount(stock.amount),
        onPress: () => onDone(stock),
      }}
      name="pantry-entry"
      title={title}
      onClose={onBack}
    >
      <SheetBody>
        <StockFields
          calendar
          stock={stock}
          onChange={(given) => setStock((held) => ({ ...held, ...given }))}
        />
      </SheetBody>
    </Sheet>
  );
}
