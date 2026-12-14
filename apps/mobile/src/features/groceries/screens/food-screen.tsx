import React, { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { Card, CardRow } from "@/components/card";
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
import { usePantryFoodDraft, usePantryQuery } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount, pantryFoods, pantryStock } from "@norish/shared/lib/pantry";

import { StockFields } from "../components/stock-fields";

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
  const { amount, expiry } = usePantryStockText().entry(entry);

  return (
    <CardRow
      after={
        <PillButton
          centred
          accessibilityLabel={`${action}, ${amount || expiry.text}`}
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

/** What the sheet shows: the food, one entry being edited, as it was seen then, or the restock of
 * a run-out food. */
type View = { kind: "food" } | { kind: "edit"; entry: PantryIngredientDto } | { kind: "restock" };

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
  const first = food.entries[0]!;
  const draft = usePantryFoodDraft(first, locale, food.entries);
  const [view, setView] = useState<View>(() =>
    restocking ? { kind: "restock" } : { kind: "food" }
  );
  const name = ingredientDisplayName(first, locale);
  const toFood = () => setView({ kind: "food" });

  if (view.kind === "edit" && food.entries.some((entry) => entry.id === view.entry.id)) {
    return (
      <StockStep
        initial={draft.asEdited(view.entry)}
        title={name}
        onBack={toFood}
        onDone={(stock) => {
          draft.setEdit(view.entry, stock);
          toFood();
        }}
      />
    );
  }

  // A housemate restocking the food meanwhile leaves nothing to restock.
  if (view.kind === "restock" && first.runOut) {
    return (
      <StockStep
        initial={draft.restock ?? { ...first, expiryDate: null }}
        title={name}
        onBack={toFood}
        onDone={(stock) => {
          draft.setRestock(stock);
          toFood();
        }}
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
      <FoodEntries
        draft={draft}
        food={food}
        onEdit={(entry) => setView({ kind: "edit", entry })}
        onRestock={() => setView({ kind: "restock" })}
      />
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
  draft,
  onEdit,
  onRestock,
}: {
  food: PantryFood;
  draft: ReturnType<typeof usePantryFoodDraft>;
  onEdit: (entry: PantryIngredientDto) => void;
  onRestock: () => void;
}) {
  const text = useText();
  const stockText = usePantryStockText();
  const first = food.entries[0]!;

  if (draft.restock) {
    return (
      <Card>
        <EntryRow
          action={text("groceries.pantry.undo")}
          entry={{ ...first, ...draft.restock, runOut: false }}
          index={0}
          onEdit={onRestock}
          onPress={() => draft.setRestock(null)}
        />
      </Card>
    );
  }

  if (first.runOut) {
    const { amount } = stockText.entry(first);

    return (
      <Card>
        <CardRow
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
            onPress={onRestock}
          />
        </CardRow>
      </Card>
    );
  }

  return (
    <Card>
      {food.entries.map((entry, index) => {
        const edited = draft.asEdited(entry);
        const thrown = stockText.entry(edited).expiry.tone === "expired";
        const goneWord = text(thrown ? "groceries.pantry.thrownAway" : "groceries.pantry.used");
        const used = draft.isUsed(entry.id);

        return (
          <EntryRow
            key={entry.id}
            action={used ? text("groceries.pantry.undo") : goneWord}
            entry={edited}
            gone={used ? goneWord : undefined}
            index={index}
            onEdit={used ? undefined : () => onEdit(entry)}
            onPress={() => draft.setUsed(entry, !used)}
          />
        );
      })}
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
