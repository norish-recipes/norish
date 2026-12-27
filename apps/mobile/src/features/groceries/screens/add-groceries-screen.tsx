import type { NativeStackNavigationProp } from "expo-router/native-stack";
import type { ComponentRef } from "react";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { CardRow } from "@/components/card";
import { CompletionBar } from "@/components/completion-bar";
import { IconButton } from "@/components/icon-button";
import { Sheet, SheetScrollGuard, SheetScrollView } from "@/components/sheet";
import { FIT_SHEET_OPTIONS, SHEET_OPTIONS } from "@/components/sheet-options";
import { Switch } from "@/components/switch";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { useNavigation, useRouter } from "expo-router";
import { Input } from "heroui-native";
import { useIntl } from "react-intl";

import {
  GROCERY_LOOKUP_DEBOUNCE_MS,
  talkTold,
  useAisleChoice,
  useGroceriesMutations,
  useGroceriesToAdd,
  useGroceryCompletions,
  useGroceryFormState,
  useParsedGroceryName,
  useRecurrenceDetection,
  useStoresQuery,
  useUsuals,
} from "@norish/shared-react/groceries";
import { useIngredientFor } from "@norish/shared-react/ingredients";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { useSettledText } from "@norish/shared-react/settled-text";

import type { RowStep } from "../components/grocery-row-step";
import { NameField } from "../components/form-parts";
import { GroceriesToAdd } from "../components/groceries-to-add";
import { GroceryRowStep } from "../components/grocery-row-step";
import { GrocerySheet } from "../components/grocery-sheet";
import { ListeningView, UnreadRows } from "../components/listening-view";
import { UsualsList, UsualsRow } from "../components/usuals";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { useListening } from "../hooks/use-listening";
import { useSpokenLanguage } from "../hooks/use-spoken-language";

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
  const listening = useListening(
    list,
    spoken,
    speaking,
    (count, failed) =>
      talkTold(
        (id, values) => intl.formatMessage({ id: `groceries.pantry.${id}` }, values),
        count,
        failed
      ),
    // Add is done: ready for the next one, or closed; a grocery typed since keeps the sheet open.
    () => {
      if (trimmed !== "") return;
      if (another) setSpeaking(false);
      else if (navigation.isFocused()) router.back();
    }
  );
  const usuals = useUsuals();
  // The form's height, which the list of all usuals keeps.
  const formHeightRef = useRef(0);
  const [usualsHeight, setUsualsHeight] = useState(0);
  const [usualsOpen, setUsualsOpen] = useState(false);
  // A row's step goes with its row, as a household switch empties the list.
  const step = rowStep && list.rows.some(({ key }) => key === rowStep.line.key) ? rowStep : null;

  // Listening opens the sheet to its full height, for the words and the rows under them.
  useEffect(() => {
    const { sheetAllowedDetents, contentStyle } = speaking
      ? { ...SHEET_OPTIONS, sheetAllowedDetents: [1] }
      : FIT_SHEET_OPTIONS;

    navigation.setOptions({ sheetAllowedDetents, contentStyle });
  }, [navigation, speaking]);

  // Several foods typed: they go to the list to be checked, not straight on.
  const foods = list.read(form.itemName);
  const several = foods.length > 1;
  const canAdd = trimmed !== "" || list.canSave;
  const addTyped = () => {
    if (form.confirmedPattern) createRecurringGrocery(trimmed, form.confirmedPattern, storeId);
    else createGrocery(trimmed, storeId);
    // The aisle is filed after the grocery is created, only where it differs from what the Store remembered.
    aisle.commit();
    form.reset();
    setAdded(added + 1);
  };
  const fillList = (named: string[]) => form.setItemName(list.fill(named));
  /** A line break only comes by paste: the list is read from it at once. */
  const changeText = (text: string) => {
    if (!/[\r\n\u2028]/.test(text)) return form.setItemName(text);
    const named = list.read(text);

    if (named.length > 1) fillList(named);
    else form.setItemName(named[0] ?? "");
  };
  /** Adds a usual to the Store chosen here; the sheet stays for the next one. */
  const addUsual = (name: string) => usuals.add(name, storeId);
  const showUsuals = () => {
    // Measured with the keyboard up: the list takes its room too, so the sheet's top stays.
    const height = formHeightRef.current + (Keyboard.metrics()?.height ?? 0);

    listening.abort();
    afterKeyboard(() => {
      setUsualsHeight(height);
      setUsualsOpen(true);
    });
  };
  const submit = () => {
    if (!canAdd) return;

    if (several) fillList(foods);
    else {
      listening.stopForAdd();
      list.add(trimmed ? addTyped : null, listening.saved);
    }
    // Add multiple keeps the keyboard up for the next one, the Add button's tap included.
    if (another) fieldRef.current?.focus();
  };
  const confirm = {
    label: intl.formatMessage({ id: "common.actions.add" }),
    disabled: !canAdd,
    onPress: submit,
  };
  const title = intl.formatMessage({ id: "groceries.mobile.addTitle" });
  /** Opens a row's step in the view's place: the talk ends first. */
  const openStep = (line: RowStep["line"], correct: boolean) =>
    afterKeyboard(() => {
      listening.abort();
      setRowStep({ line, text: correct ? list.open(line, formatUnitOnly) : null });
    });
  const leaveStep = () => afterKeyboard(() => setRowStep(null));
  const toAdd = (
    <GroceriesToAdd
      hasStores={stores.length > 0}
      heading={!speaking}
      lines={list.lines}
      markNew={speaking}
      onOpen={(line) => openStep(line, true)}
      onRemove={(line) => list.remove(line.key)}
      onStore={(line) => openStep(line, false)}
    >
      {listening.parts.length > 0 ? (
        <UnreadRows first={list.rows.length === 0} listening={listening} />
      ) : null}
    </GroceriesToAdd>
  );

  if (step) return <GroceryRowStep list={list} step={step} stores={stores} onLeave={leaveStep} />;
  if (speaking) {
    return (
      <Sheet confirm={confirm} name="add-grocery" title={title} onClose={() => setSpeaking(false)}>
        <ListeningView
          listening={listening}
          noFoodsLine={intl.formatMessage({ id: "groceries.panel.noGroceriesHeard" })}
          rows={list.rows}
          spoken={spoken}
        >
          {toAdd}
        </ListeningView>
      </Sheet>
    );
  }
  if (usualsOpen) {
    return (
      <Sheet
        back
        height={usualsHeight}
        name="add-grocery-usuals"
        title={intl.formatMessage({ id: "groceries.usuals.title" })}
        onClose={() => setUsualsOpen(false)}
      >
        <SheetScrollGuard />
        <SheetScrollView nested>
          <UsualsList usuals={usuals.all} onAdd={addUsual} />
        </SheetScrollView>
      </Sheet>
    );
  }
  // The rows have Stores of their own: the form's rows are for a typed grocery.
  const fieldsHidden = several || (trimmed === "" && list.rows.length > 0);

  const showsUsuals =
    trimmed === "" && !form.confirmedPattern && list.rows.length === 0 && usuals.chips.length > 0;

  return (
    <GrocerySheet
      actions={{ confirm }}
      aisleId={aisle.aisleId}
      aisles={groceryName === "" ? [] : aisle.aisles}
      detected={detectedPattern?.pattern ?? null}
      field={
        <View className="gap-3">
          <View className="flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
              <NameField
                completes
                fieldRef={fieldRef}
                keepsFocus={another}
                takesLines
                placeholderId="groceries.panel.editPlaceholder"
                testID="add-grocery-field"
                value={form.itemName}
                onBlur={() => setFocused(false)}
                onChange={changeText}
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
                onPress={() => {
                  // Ends the last talk, whose slow Add would else close this one.
                  listening.abort();
                  afterKeyboard(() => setSpeaking(true));
                }}
              />
            ) : null}
          </View>
          {showsUsuals ? (
            <UsualsRow usuals={usuals.chips} onAdd={addUsual} onShowAll={showUsuals} />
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
      toAdd={
        <>
          {toAdd}
          {/* The usuals row's room, kept empty so the fit sheet holds its height without it. */}
          {showsUsuals || fieldsHidden ? null : <View className="h-9" testID="usuals-room" />}
        </>
      }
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
      onLayout={({ nativeEvent }) => (formHeightRef.current = nativeEvent.layout.height)}
      // A slow Add closes the sheet no more once something is open.
      onOpenStep={listening.abort}
      onConfirmDetected={() => form.handleConfirmPattern(detectedPattern)}
      onRepeat={(pattern) => form.setConfirmedPattern(pattern)}
      onStore={setStoreId}
    />
  );
}
