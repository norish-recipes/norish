"use client";

import { useEffect, useRef } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { PantryAddStep, PantryScanStep, ToAddFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useFoodChoice, useRowStep } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { writtenBarcode } from "@norish/shared/lib/barcode";

import { OpenFoodFactsCredit } from "./barcode-scanner";
import { EntryStep } from "./entry-step";
import { OfferTiles } from "./offer-tiles";
import { PantryField } from "./pantry-field";

/** A held scan whose answer is on the way: the code, and Done greyed until it comes. */
export function LookingStep({ code }: { code: string }) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");

  return (
    <>
      <Panel.Body sections data-testid="pantry-looking-step">
        <div className="bg-default flex items-center gap-3 rounded-2xl p-4">
          <Spinner size="sm" />
          <div className="min-w-0">
            <p className="text-muted font-semibold">{t("lookingUp")}</p>
            <p className="text-muted text-sm tabular-nums">{writtenBarcode(code)}</p>
          </div>
        </div>
        <OpenFoodFactsCredit />
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton isDisabled action="done">
            {tActions("done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}

/** "Which food is this?": the shared choice, drawn as the Pantry's field over its offer tiles. */
function FoodChoice({
  items,
  first,
  chosen,
  onChoose,
}: {
  items: readonly PantryIngredientDto[];
  first: string;
  chosen: ToAddFood | null;
  onChoose: (food: ToAddFood | null) => void;
}) {
  const words = usePantryOfferWords();
  const { field, type, isChosen } = useFoodChoice(items, words.locale, chosen, onChoose, first);
  const { offers } = usePantryOffers(field, items, words);
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => fieldRef.current?.focus(), []);
  useIngredientIcons(offers.map((offer) => offer.ingredientId));

  return (
    <>
      <PantryField
        data-testid="pantry-scan-food"
        fieldRef={fieldRef}
        value={field.draft}
        onChange={type}
      />
      <OfferTiles isAdded={isChosen} offers={offers} onOpen={onChoose} />
    </>
  );
}

/** A row's entry step, drawn from the shared `useRowStep`: Change swaps the food for "Which food
 * is this?", and a scanned code's asks for its food, with the code Save teaches. */
export function RowEntryStep({
  step,
  items,
  detail,
  onChange,
  onDone,
}: {
  step: PantryScanStep | PantryAddStep;
  items: readonly PantryIngredientDto[];
  detail?: string;
  /** Change was pressed, for the panel's title. */
  onChange: () => void;
  onDone: (stock: PantryStock, food: ToAddFood) => boolean;
}) {
  const t = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();
  const row = useRowStep(step, onDone);
  const { scan, changing } = row;

  return (
    <EntryStep
      detail={
        scan === null
          ? detail
          : scan.size
            ? t("scannedPack", { size: formatAmountUnit(scan.size.amount, scan.size.unit) })
            : t("scanned")
      }
      footnote={
        scan === null ? undefined : (
          <>
            {changing ? (
              <p className="text-muted text-xs">
                {t("barcodeTeaches", { code: writtenBarcode(scan.code) })}
              </p>
            ) : null}
            <OpenFoodFactsCredit />
          </>
        )
      }
      isReady={row.chosen !== null}
      step={step}
      top={
        changing ? (
          <FoodChoice chosen={row.chosen} first={row.first} items={items} onChoose={row.choose} />
        ) : undefined
      }
      onChange={
        changing
          ? undefined
          : () => {
              row.change();
              onChange();
            }
      }
      onDone={row.done}
    />
  );
}
