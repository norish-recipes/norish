import type { SheetSearchInput } from "@/components/sheet-search-field";
import type { ReactNode } from "react";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Card } from "@/components/card";
import { IngredientIcon, IngredientIconSlots } from "@/components/ingredient-icon";
import { PillButton } from "@/components/pill-button";
import { FitSheet } from "@/components/sheet";
import { SheetSearchField } from "@/components/sheet-search-field";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { closeSheet } from "@/lib/after-sheet";
import { successNotification } from "@/lib/haptics";
import { useIntl } from "react-intl";

import type { PantryAddStep, PantryScanStep, ToAddFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import {
  sameListedFood,
  typedChoice,
  usePantryField,
  usePantryQuery,
} from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { writtenBarcode } from "@norish/shared/lib/barcode";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { FoodTile, FoodTiles } from "../components/food-tile";
import { OpenFoodFactsCredit } from "../components/scan-parts";
import { StockFields } from "../components/stock-fields";
import { useAfterKeyboard } from "../hooks/use-after-keyboard";
import { pantryAddSheet, pantryEntry, usePantryAddSheet } from "../utils/pantry-add-requests";

const foodIdOf = (food: ToAddFood | null) =>
  food && typeof food !== "string" ? food.ingredientId : null;

/** A Done that acts once: the sheet stays up until the keyboard is down, so a second Done would
 * add the food again. `finish` is false where the list refused it. */
function useDone(finish: () => boolean) {
  const afterKeyboard = useAfterKeyboard();
  const doneRef = useRef(false);

  return () => {
    if (doneRef.current || !finish()) return;
    doneRef.current = true;
    successNotification();
    afterKeyboard(closeSheet);
  };
}

/** The food the step is for: its icon, name and a line under it, and an action at its end. */
function FoodCard({
  food,
  detail,
  action,
}: {
  food: ToAddFood;
  detail?: string;
  action?: ReactNode;
}) {
  const intl = useIntl();
  const foodId = foodIdOf(food);

  return (
    <Card>
      <IngredientIconSlots rows={[{ foodId }]}>
        <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
          <IngredientIcon ingredientId={foodId} />
          <View className="min-w-0 flex-1">
            <Text className="text-foreground text-base">{foodDisplayName(food, intl.locale)}</Text>
            {detail ? <Text className="text-muted text-sm">{detail}</Text> : null}
          </View>
          {action}
        </View>
      </IngredientIconSlots>
    </Card>
  );
}

/** A food's amount, unit and Expiry Date over the Add sheet: before it is on the "to add" list, or
 * while it is; or a scanned code's, read from the open Add sheet. Done hands them to the list; only
 * the Add sheet's Add saves. */
export function PantryEntryScreen() {
  const [request] = useState(pantryEntry.take);

  // A relaunch restores the route without the request that opened it.
  useEffect(() => {
    if (!request) closeSheet();
  }, [request]);

  if (!request) return null;

  return "scan" in request ? (
    <ScanEntry scanKey={request.scan} />
  ) : (
    <FoodEntry detail={request.detail} finish={request.finish} step={request.step} />
  );
}

function FoodEntry({
  step,
  detail,
  finish,
}: {
  step: PantryAddStep;
  detail?: string;
  finish: (stock: PantryStock) => boolean;
}) {
  const intl = useIntl();
  const [stock, setStock] = useState(step.initial);
  const done = useDone(() => finish(stock));

  useIngredientIcons([foodIdOf(step.food)].filter((id): id is string => id !== null));

  return (
    <FitSheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.done" }),
        disabled: !isHoldablePantryAmount(stock.amount),
        onPress: done,
      }}
      name="pantry-entry-step"
      title={foodDisplayName(step.food, intl.locale)}
    >
      <FoodCard detail={detail} food={step.food} />
      <StockFields
        stock={stock}
        onChange={(given) => setStock((held) => ({ ...held, ...given }))}
      />
    </FitSheet>
  );
}

/** A scanned code's step, which follows its row: looking it up, then its food or "Which food is
 * this?". A held scan lives only here, so leaving it any way but Done forgets it. */
function ScanEntry({ scanKey }: { scanKey: string }) {
  const intl = useIntl();
  const sheet = usePantryAddSheet();
  const step = sheet?.adding.scanStep(scanKey) ?? null;
  const gone = step === null;

  // Its row went: removed, a household switch, or the Add sheet closed.
  useEffect(() => {
    if (gone) closeSheet();
  }, [gone]);
  useEffect(
    () => () => {
      const list = pantryAddSheet.get()?.adding.list;

      if (list?.held?.key === scanKey) list.drop();
    },
    [scanKey]
  );

  if (!sheet || !step) return null;
  if (step.scan.looking) {
    return (
      <FitSheet
        confirm={{ label: intl.formatMessage({ id: "common.actions.done" }), disabled: true }}
        name="pantry-entry-step"
        title={intl.formatMessage({ id: "groceries.pantry.lookingUp" })}
      >
        <Card>
          <View className="min-h-14 flex-row items-center gap-3 px-4 py-2" testID="pantry-looking">
            <ActivityIndicator size="small" />
            <View className="min-w-0 flex-1">
              <Text className="text-muted text-base">
                {intl.formatMessage({ id: "groceries.pantry.lookingUp" })}
              </Text>
              <Text className="text-muted text-sm tabular-nums">
                {writtenBarcode(step.scan.code)}
              </Text>
            </View>
          </View>
        </Card>
        <OpenFoodFactsCredit />
      </FitSheet>
    );
  }

  // Once the answer is in, the step starts again from it.
  return (
    <ScanForm
      key={String(step.food === null)}
      finish={(stock, chosen) => sheet.adding.finish(step, stock, chosen)}
      step={step}
    />
  );
}

/** A scanned code's food, which Change replaces, or "Which food is this?" with the code the
 * household is taught on Save. */
function ScanForm({
  step,
  finish,
}: {
  step: PantryScanStep;
  finish: (stock: PantryStock, chosen: ToAddFood) => boolean;
}) {
  const intl = useIntl();
  const { formatAmountUnit } = useUnitFormatter(intl.locale);
  const [stock, setStock] = useState(step.initial);
  const [chosen, setChosen] = useState(step.food);
  const [changing, setChanging] = useState(step.food === null);
  const done = useDone(() => chosen !== null && finish(stock, chosen));
  const text = (id: string, values?: Record<string, string>) =>
    intl.formatMessage({ id: `groceries.pantry.${id}` }, values);
  const { size, code } = step.scan;

  useIngredientIcons([foodIdOf(step.food)].filter((id): id is string => id !== null));

  return (
    <FitSheet
      confirm={{
        label: intl.formatMessage({ id: "common.actions.done" }),
        disabled: chosen === null || !isHoldablePantryAmount(stock.amount),
        onPress: done,
      }}
      name="pantry-entry-step"
      title={changing || !step.food ? text("whichFood") : foodDisplayName(step.food, intl.locale)}
    >
      {changing || !step.food ? (
        <FoodChoice chosen={chosen} onChoose={setChosen} />
      ) : (
        <FoodCard
          action={
            <PillButton
              compact
              label={text("change")}
              testID="pantry-scan-change"
              onPress={() => {
                setChosen(null);
                setChanging(true);
              }}
            />
          }
          detail={
            size
              ? text("scannedPack", { size: formatAmountUnit(size.amount, size.unit) })
              : text("scanned")
          }
          food={step.food}
        />
      )}
      <StockFields
        stock={stock}
        onChange={(given) => setStock((held) => ({ ...held, ...given }))}
      />
      {changing || !step.food ? (
        <Text className="text-muted px-2 text-xs">
          {text("barcodeTeaches", { code: writtenBarcode(code) })}
        </Text>
      ) : null}
      <OpenFoodFactsCredit />
    </FitSheet>
  );
}

/** "Which food is this?": the Pantry's field with its kept foods and catalogue matches; a tile
 * chooses its food, and a typed name with no match is taken as typed. */
function FoodChoice({
  chosen,
  onChoose,
}: {
  chosen: ToAddFood | null;
  onChoose: (food: ToAddFood | null) => void;
}) {
  const intl = useIntl();
  const words = usePantryOfferWords();
  const rules = useSpellingRules();
  const { items } = usePantryQuery();
  const field = usePantryField(items, words.locale, rules);
  const { offers } = usePantryOffers(field, items, words);
  const fieldRef = useFocusOnMount<SheetSearchInput>();

  useIngredientIcons(offers.flatMap((offer) => (offer.ingredientId ? [offer.ingredientId] : [])));

  return (
    <>
      <SheetSearchField
        fieldRef={fieldRef}
        label={intl.formatMessage({ id: "groceries.pantry.fieldPlaceholder" })}
        maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
        testID="pantry-scan-food"
        value={field.draft}
        onChange={(value) => {
          field.setDraft(value);
          onChoose(typedChoice(value));
        }}
      />
      {offers.length > 0 ? (
        <FoodTiles
          foods={offers}
          render={(offer) => (
            <FoodTile
              key={offer.key}
              added={chosen !== null && sameListedFood(offer.food, chosen, rules)}
              detail={offer.detail}
              ingredientId={offer.ingredientId}
              name={offer.name}
              testID={`pantry-scan-choice-${offers.indexOf(offer)}`}
              onOpen={() => onChoose(offer.food)}
            />
          )}
        />
      ) : null}
    </>
  );
}
