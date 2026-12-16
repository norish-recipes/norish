import type { SheetSearchInput } from "@/components/sheet-search-field";
import React, { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Card } from "@/components/card";
import { SheetSearchField } from "@/components/sheet-search-field";
import { useFocusOnMount } from "@/hooks/use-focus-on-mount";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { closeSheet } from "@/lib/after-sheet";
import { useIntl } from "react-intl";

import type { PantryAddStep, PantryScanStep, ToAddFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useFoodChoice, usePantryQuery, useRowStep } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { writtenBarcode } from "@norish/shared/lib/barcode";

import { usePantryAddSheet } from "../utils/pantry-add-requests";
import { EntryStep, StepSheet } from "./entry-step";
import { FoodTile, FoodTiles } from "./food-tile";
import { OpenFoodFactsCredit } from "./scan-parts";

/** A scanned code's step, which follows its row: looking it up, then its food or "Which food is
 * this?". A held scan lives only here, so leaving it any way but Done forgets it. */
export function ScanEntry({ scanKey }: { scanKey: string }) {
  const intl = useIntl();
  const actions = usePantryAddSheet((state) => state.actions);
  // Its row, so the step follows each change of it.
  const row = usePantryAddSheet(
    (state) =>
      state.rows.find((one) => one.key === scanKey) ??
      (state.held?.key === scanKey ? state.held : null)
  );
  const step = row && actions ? actions.scanStep(scanKey) : null;
  const gone = step === null;

  // Its row went: removed, a household switch, or the Add sheet closed.
  useEffect(() => {
    if (gone) closeSheet();
  }, [gone]);
  useEffect(
    () => () => {
      const { held, actions: now } = usePantryAddSheet.getState();

      if (held?.key === scanKey) now?.drop();
    },
    [scanKey]
  );

  if (!actions || !step) return null;
  if (step.scan.looking) {
    const lookingUp = intl.formatMessage({ id: "groceries.pantry.lookingUp" });

    return (
      <StepSheet ready={false} title={lookingUp}>
        <Card>
          <View className="min-h-14 flex-row items-center gap-3 px-4 py-2" testID="pantry-looking">
            <ActivityIndicator size="small" />
            <View className="min-w-0 flex-1">
              <Text className="text-muted text-base">{lookingUp}</Text>
              <Text className="text-muted text-sm tabular-nums">
                {writtenBarcode(step.scan.code)}
              </Text>
            </View>
          </View>
        </Card>
        <OpenFoodFactsCredit />
      </StepSheet>
    );
  }

  // Once the answer is in, the step starts again from it.
  return (
    <RowForm
      key={String(step.food === null)}
      finish={(stock, chosen) => actions.finish(step, stock, chosen)}
      step={step}
    />
  );
}

/** A row's step, drawn from the shared `useRowStep`: Change swaps the food for "Which food is
 * this?", and a scanned code's asks for its food, with the code the household is taught on Save. */
export function RowForm({
  step,
  detail,
  finish,
}: {
  step: PantryScanStep | PantryAddStep;
  detail?: string;
  finish: (stock: PantryStock, chosen: ToAddFood) => boolean;
}) {
  const intl = useIntl();
  const { formatAmountUnit } = useUnitFormatter(intl.locale);
  const row = useRowStep(step, finish);
  const { scan, changing } = row;
  const text = (id: string, values?: Record<string, string>) =>
    intl.formatMessage({ id: `groceries.pantry.${id}` }, values);

  return (
    <EntryStep
      detail={
        scan === null
          ? detail
          : scan.size
            ? text("scannedPack", { size: formatAmountUnit(scan.size.amount, scan.size.unit) })
            : text("scanned")
      }
      footnote={
        scan === null ? undefined : (
          <>
            {changing ? (
              <Text className="text-muted px-2 text-xs">
                {text("barcodeTeaches", { code: writtenBarcode(scan.code) })}
              </Text>
            ) : null}
            <OpenFoodFactsCredit />
          </>
        )
      }
      ready={row.chosen !== null}
      step={step}
      title={changing ? text("whichFood") : undefined}
      top={
        changing ? (
          <FoodChoice chosen={row.chosen} first={row.first} onChoose={row.choose} />
        ) : undefined
      }
      onChange={row.change}
      onDone={row.done}
    />
  );
}

/** "Which food is this?": the shared choice, drawn as the Pantry's field over its food tiles. */
function FoodChoice({
  first,
  chosen,
  onChoose,
}: {
  first: string;
  chosen: ToAddFood | null;
  onChoose: (food: ToAddFood | null) => void;
}) {
  const intl = useIntl();
  const { items } = usePantryQuery();
  const words = usePantryOfferWords();
  const { field, type, isChosen } = useFoodChoice(items, words.locale, chosen, onChoose, first);
  const { offers } = usePantryOffers(field, items, words);
  const fieldRef = useFocusOnMount<SheetSearchInput>();
  const actions = usePantryAddSheet((state) => state.actions);

  // Offers of a name the member hasn't changed show only icons already here.
  useIngredientIcons(
    actions?.askedIcons(field.typed === "" ? [] : offers.map((offer) => offer.ingredientId)) ?? []
  );

  return (
    <>
      <SheetSearchField
        fieldRef={fieldRef}
        label={intl.formatMessage({ id: "groceries.pantry.fieldLabel" })}
        maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
        testID="pantry-scan-food"
        value={field.draft}
        onChange={type}
      />
      {offers.length > 0 ? (
        <FoodTiles
          foods={offers}
          render={(offer) => (
            <FoodTile
              key={offer.key}
              added={isChosen(offer.food)}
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
