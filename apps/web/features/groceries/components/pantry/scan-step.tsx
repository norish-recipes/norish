"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { PantryAddStep, PantryScanStep, ToAddFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useFoodChoice } from "@norish/shared-react/groceries";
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

/** A row's entry step: its food, which Change replaces through "Which food is this?", its field
 * starting at a typed name. A scanned code's asks for its food, with the code Save teaches. */
export function RowEntryStep({
  step,
  items,
  detail,
  changing: changed,
  onChange,
  onDone,
}: {
  step: PantryScanStep | PantryAddStep;
  items: readonly PantryIngredientDto[];
  detail?: string;
  /** Change was pressed: the food field shows in place of the food. */
  changing: boolean;
  onChange: () => void;
  onDone: (stock: PantryStock, food: ToAddFood) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();
  const [chosen, setChosen] = useState<ToAddFood | null>(step.food);
  const changing = changed || step.food === null;
  const named = typeof step.food === "string" ? step.food : null;
  const scan = "scan" in step ? step.scan : null;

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
      isReady={chosen !== null}
      step={step}
      top={
        changing ? (
          <FoodChoice chosen={chosen} first={named ?? ""} items={items} onChoose={setChosen} />
        ) : undefined
      }
      onChange={
        changing
          ? undefined
          : () => {
              setChosen(named);
              onChange();
            }
      }
      onDone={(stock) => {
        if (chosen !== null) onDone(stock, chosen);
      }}
    />
  );
}
