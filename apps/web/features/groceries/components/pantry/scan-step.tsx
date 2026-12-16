"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { InputGroup, Spinner, TextField } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PantryScanStep, PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { useSpellingRules } from "@norish/shared-react/config";
import { pantryOffers, usePantryField } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { writtenBarcode } from "@norish/shared/lib/barcode";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

import { OpenFoodFactsCredit } from "./barcode-scanner";
import { EntryStep } from "./entry-step";
import { OfferTiles } from "./offer-tiles";

type Food = string | PickedFood;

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
  chosen: Food | null;
  onChoose: (food: Food | null) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const rules = useSpellingRules();
  const stockText = usePantryStockText();
  const { draft, setDraft, typed, known } = usePantryField(items, locale, rules);
  const { matches } = usePantryCatalogue(
    typed,
    locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const offers =
    typed === ""
      ? []
      : pantryOffers(
          { known, matches },
          {
            locale,
            say: (message, values) => t(message, values),
            stock: (food) => stockText.card(food).stock,
          }
        );
  const isChosen = (food: Food) =>
    chosen !== null &&
    (typeof food === "string" || typeof chosen === "string"
      ? food === chosen
      : food.ingredientId === chosen.ingredientId);
  const pick = (food: Food) => onChoose(isChosen(food) ? null : food);
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => fieldRef.current?.focus(), []);

  useIngredientIcons(known.map((food) => food.entries[0]!.ingredientId));

  return (
    <>
      <TextField
        aria-label={t("fieldLabel")}
        value={draft}
        onChange={(text) => {
          setDraft(text);
          const name = text.trim();

          onChoose(name !== "" && !namesNoFood(name) ? name : null);
        }}
      >
        <InputGroup className="h-12" variant="secondary">
          <InputGroup.Prefix className="pl-4">
            <MagnifyingGlassIcon aria-hidden className="text-muted size-5" />
          </InputGroup.Prefix>
          <InputGroup.Input
            ref={fieldRef}
            data-testid="pantry-scan-food"
            maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
            placeholder={t("fieldPlaceholder")}
            style={FIELD_STYLE}
          />
        </InputGroup>
      </TextField>
      <OfferTiles
        isAdded={isChosen}
        offers={offers}
        onOpen={(food) => pick(food)}
        onToggle={pick}
      />
    </>
  );
}

/** A scanned code's entry step: its food from the answer, or "Which food is this?" with the code
 * the household is taught on Save. */
export function ScanEntryStep({
  step,
  items,
  onDone,
}: {
  step: PantryScanStep;
  items: readonly PantryIngredientDto[];
  onDone: (stock: PantryStock, food: Food) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();
  const [chosen, setChosen] = useState<Food | null>(step.food);
  const { size } = step;
  const asking = step.food === null;

  return (
    <EntryStep
      detail={
        size ? t("scannedPack", { size: formatAmountUnit(size.amount, size.unit) }) : t("scanned")
      }
      footnote={
        asking ? (
          <p className="text-muted text-xs">
            {t("barcodeTeaches", { code: writtenBarcode(step.code) })}
          </p>
        ) : step.held ? (
          <OpenFoodFactsCredit />
        ) : null
      }
      isReady={chosen !== null}
      step={step}
      top={asking ? <FoodChoice chosen={chosen} items={items} onChoose={setChosen} /> : undefined}
      onDone={(stock) => {
        if (chosen !== null) onDone(stock, chosen);
      }}
    />
  );
}
