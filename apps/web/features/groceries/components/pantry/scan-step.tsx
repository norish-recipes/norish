"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { usePantryOfferWords } from "@/hooks/use-pantry-stock-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { PantryScanStep, ToAddFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import { sameListedFood, usePantryField } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryOffers } from "@norish/shared-react/ingredients";
import { writtenBarcode } from "@norish/shared/lib/barcode";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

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

/** "Which food is this?": the Pantry's field with its kept foods and catalogue matches; a tile
 * chooses its food, and a typed name with no match is taken as typed. */
function FoodChoice({
  items,
  chosen,
  onChoose,
}: {
  items: readonly PantryIngredientDto[];
  chosen: ToAddFood | null;
  onChoose: (food: ToAddFood | null) => void;
}) {
  const words = usePantryOfferWords();
  const rules = useSpellingRules();
  const field = usePantryField(items, words.locale, rules);
  const { offers } = usePantryOffers(field, items, words);
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => fieldRef.current?.focus(), []);

  useIngredientIcons(field.known.map((food) => food.entries[0]!.ingredientId));

  return (
    <>
      <PantryField
        data-testid="pantry-scan-food"
        fieldRef={fieldRef}
        value={field.draft}
        onChange={(text) => {
          field.setDraft(text);
          const name = text.trim();

          onChoose(name !== "" && !namesNoFood(name) ? name : null);
        }}
      />
      <OfferTiles
        isAdded={(food) => chosen !== null && sameListedFood(food, chosen, rules)}
        offers={offers}
        onOpen={onChoose}
      />
    </>
  );
}

/** A scanned code's entry step: its food from the answer, which Change replaces, or "Which food is
 * this?" with the code the household is taught on Save. */
export function ScanEntryStep({
  step,
  items,
  changing: changed,
  onChange,
  onDone,
}: {
  step: PantryScanStep;
  items: readonly PantryIngredientDto[];
  /** Change was pressed: the food field shows in place of the food. */
  changing: boolean;
  onChange: () => void;
  onDone: (stock: PantryStock, food: ToAddFood) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();
  const [chosen, setChosen] = useState<ToAddFood | null>(step.food);
  const changing = changed || step.food === null;
  const { size, code } = step.scan;

  return (
    <EntryStep
      detail={
        size ? t("scannedPack", { size: formatAmountUnit(size.amount, size.unit) }) : t("scanned")
      }
      footnote={
        <>
          {changing ? (
            <p className="text-muted text-xs">
              {t("barcodeTeaches", { code: writtenBarcode(code) })}
            </p>
          ) : null}
          <OpenFoodFactsCredit />
        </>
      }
      isReady={chosen !== null}
      step={step}
      top={changing ? <FoodChoice chosen={chosen} items={items} onChoose={setChosen} /> : undefined}
      onChange={
        changing
          ? undefined
          : () => {
              setChosen(null);
              onChange();
            }
      }
      onDone={(stock) => {
        if (chosen !== null) onDone(stock, chosen);
      }}
    />
  );
}
