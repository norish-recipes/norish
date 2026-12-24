import type { NativeStackNavigationProp } from "expo-router/native-stack";
import type { ComponentRef, ReactNode } from "react";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { CardRow } from "@/components/card";
import { CompletionBar } from "@/components/completion-bar";
import { IconButton } from "@/components/icon-button";
import { Sheet } from "@/components/sheet";
import { FIT_SHEET_OPTIONS, SHEET_OPTIONS } from "@/components/sheet-options";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useNavigation, useRouter } from "expo-router";
import { Input } from "heroui-native";
import { useIntl } from "react-intl";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import {
  GROCERY_LOOKUP_DEBOUNCE_MS,
  useAisleChoice,
  useGroceriesMutations,
  useGroceriesToAdd,
  useGroceryCompletions,
  useGroceryFormState,
  useParsedGroceryName,
  useRecurrenceDetection,
  useStoresQuery,
} from "@norish/shared-react/groceries";
import { useIngredientFor } from "@norish/shared-react/ingredients";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { useSettledText } from "@norish/shared-react/settled-text";

import { CorrectGrocerySheet } from "../components/correct-grocery-sheet";
import { NameField } from "../components/form-parts";
import { GroceriesToAdd } from "../components/groceries-to-add";
import { GrocerySheet, StoreChoices } from "../components/grocery-sheet";
import { ListeningView } from "../components/listening-view";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { useListening } from "../hooks/use-listening";
import { useSpokenLanguage } from "../hooks/use-spoken-language";

/** A spoken row's step, in the place of what it was opened from: its text, or its Store. */
type RowStep = { line: GroceryToAdd; text: string | null };

/** Add groceries: the text, a Store and a repeat, the sheet staying open for the next one, or
 * several spoken into a list of their own. */
export function AddGroceriesScreen() {
  const intl = useIntl();
  const router = useRouter();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  const afterKeyboard = useAfterKeyboard();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const { stores } = useStoresQuery();
  const { createGrocery, createRecurringGrocery } = useGroceriesMutations();
  const form = useGroceryFormState();
  const [storeId, setStoreId] = useState<string | null>(null);
  const [another, setAnother] = useState(true);
  // One per grocery added, so the sheet that stays open starts the next one afresh.
  const [added, setAdded] = useState(0);
  const [focused, setFocused] = useState(false);
  const fieldRef = useFocusOnMount<ComponentRef<typeof Input>>();
  const { detectedPattern } = useRecurrenceDetection({ itemName: form.itemName });
  const groceryName = useParsedGroceryName(form.itemName);
  const ingredientId = useIngredientFor(
    groceryName,
    useSettledText(groceryName, GROCERY_LOOKUP_DEBOUNCE_MS)
  );
  const store = stores.find((candidate) => candidate.id === storeId) ?? null;
  const aisle = useAisleChoice({ groceryName, ingredientId, store, resetOn: added });
  const trimmed = form.itemName.trim();
  const completions = useGroceryCompletions(form.itemName);

  const list = useGroceriesToAdd();
  const spoken = useSpokenLanguage(intl.locale);
  const [speaking, setSpeaking] = useState(false);
  const [rowStep, setRowStep] = useState<RowStep | null>(null);
  /** After an add: ready for the next one, or done. */
  const finish = () => {
    if (another) setSpeaking(false);
    else if (navigation.isFocused()) router.back();
  };
  const listening = useListening(
    list,
    spoken,
    speaking,
    (count, failed) =>
      [
        intl.formatMessage({ id: "groceries.pantry.heardFoods" }, { count }),
        ...(failed ? [intl.formatMessage({ id: "groceries.pantry.partUnread" })] : []),
      ].join(". "),
    // Ends as Add would have; a grocery typed since keeps the sheet open.
    () => trimmed === "" && finish()
  );
  // A row's step goes with its row, as a household switch empties the list.
  const step = rowStep && list.rows.some(({ key }) => key === rowStep.line.key) ? rowStep : null;

  // Listening opens the sheet to its full height, for the words and the rows under them.
  useEffect(() => {
    const { sheetAllowedDetents, contentStyle } = speaking
      ? { ...SHEET_OPTIONS, sheetAllowedDetents: [1] }
      : FIT_SHEET_OPTIONS;

    navigation.setOptions({ sheetAllowedDetents, contentStyle });
  }, [navigation, speaking]);

  const canAdd = trimmed !== "" || list.canSave;
  const submit = () => {
    if (!canAdd) return;
    const { reading } = listening;

    // Nothing heard after Add reaches the list, but what is still being read does.
    if (reading) listening.stop();
    else listening.stopForGood();
    if (trimmed) {
      if (form.confirmedPattern) createRecurringGrocery(trimmed, form.confirmedPattern, storeId);
      else createGrocery(trimmed, storeId);
      // The aisle is filed after the grocery is created, only where it differs from what the Store remembered.
      aisle.commit();
      form.reset();
      setAdded(added + 1);
    }
    list.save();
    // Add multiple keeps the keyboard up for the next one, the Add button's tap included.
    if (another) fieldRef.current?.focus();
    if (reading) listening.saved();
    else finish();
  };
  const confirm = {
    label: intl.formatMessage({ id: "common.actions.add" }),
    disabled: !canAdd,
    onPress: submit,
  };
  const title = intl.formatMessage({ id: "groceries.mobile.addTitle" });
  /** Opens a row's step in the view's place: the talk ends first. */
  const openStep = (line: GroceryToAdd, correct: boolean) =>
    afterKeyboard(() => {
      listening.abort();
      setRowStep({ line, text: correct ? list.open(line, formatUnitOnly) : null });
    });
  const leaveStep = () => afterKeyboard(() => setRowStep(null));
  const toAdd = (unread?: ReactNode) => (
    <GroceriesToAdd
      hasStores={stores.length > 0}
      heading={!speaking}
      lines={list.lines}
      markNew={speaking}
      onOpen={(line) => openStep(line, true)}
      onRemove={(line) => list.remove(line.key)}
      onStore={(line) => openStep(line, false)}
    >
      {unread}
    </GroceriesToAdd>
  );

  if (step?.text != null) {
    return (
      <CorrectGrocerySheet
        text={step.text}
        onClose={leaveStep}
        onDone={(text) => {
          const done = list.correct(step.line, text);

          if (done) leaveStep();

          return done;
        }}
      />
    );
  }
  if (step) {
    return (
      <Sheet
        back
        name="grocery-to-add-store"
        title={intl.formatMessage({ id: "groceries.mobile.store" })}
        onClose={leaveStep}
      >
        <StoreChoices
          noStoreLabelId="groceries.mobile.automatic"
          stores={stores}
          value={step.line.store?.id ?? null}
          onPick={(id) => {
            list.setStore(step.line.key, id);
            leaveStep();
          }}
        />
      </Sheet>
    );
  }
  if (speaking) {
    return (
      <Sheet confirm={confirm} name="add-grocery" title={title} onClose={() => setSpeaking(false)}>
        <ListeningView
          listening={listening}
          noFoodsLine={intl.formatMessage({ id: "groceries.panel.noGroceriesHeard" })}
          rows={list.rows}
          spoken={spoken}
          toAdd={toAdd}
        />
      </Sheet>
    );
  }
  // The rows have Stores of their own: the form's rows are for a typed grocery.
  const fieldsHidden = trimmed === "" && list.rows.length > 0;

  return (
    <GrocerySheet
      actions={{ confirm }}
      aisleId={aisle.aisleId}
      aisles={groceryName === "" ? [] : aisle.aisles}
      detected={detectedPattern?.pattern ?? null}
      field={
        <View className="flex-row items-center gap-2">
          <View className="min-w-0 flex-1">
            <NameField
              completes
              fieldRef={fieldRef}
              keepsFocus={another}
              placeholderId="groceries.panel.editPlaceholder"
              testID="add-grocery-field"
              value={form.itemName}
              onBlur={() => setFocused(false)}
              onChange={form.setItemName}
              onFocus={() => setFocused(true)}
              onSubmit={submit}
            />
          </View>
          {spoken.locales ? (
            <IconButton
              field
              icon="mic-outline"
              label={intl.formatMessage({ id: "groceries.pantry.speak" })}
              testID="add-grocery-mic"
              onPress={() => afterKeyboard(() => setSpeaking(true))}
            />
          ) : null}
        </View>
      }
      fieldsHidden={fieldsHidden}
      keyboardBar={
        <CompletionBar
          fit
          completions={completions.offered}
          focused={focused}
          onFill={form.setItemName}
        />
      }
      name="add-grocery"
      noStoreLabelId="groceries.mobile.automatic"
      repeat={form.confirmedPattern}
      storeId={storeId}
      stores={stores}
      title={title}
      toAdd={toAdd()}
      trailingRows={
        <CardRow
          first={fieldsHidden}
          label={intl.formatMessage({ id: "groceries.panel.addMultiple" })}
        >
          <Switch
            accessibilityLabel={intl.formatMessage({ id: "groceries.panel.addMultiple" })}
            isSelected={another}
            testID="add-grocery-another"
            onSelectedChange={setAnother}
          />
        </CardRow>
      }
      onAisle={aisle.setAisleId}
      onConfirmDetected={() => form.handleConfirmPattern(detectedPattern)}
      onRepeat={(pattern) => form.setConfirmedPattern(pattern)}
      onStore={setStoreId}
    />
  );
}
