"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import UiSwitch from "@/components/shared/ui-switch";
import { useHasCamera } from "@/features/groceries/hooks/use-barcode-camera";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { ChevronLeftIcon, MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { Button, InputGroup, TextField } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type {
  PantryAddStart,
  PantryAddStep,
  PickedFood,
  ToAddRow,
} from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { pantryOffers, usePantryAddScreen } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

import {
  OpenFoodFactsCredit,
  ScanButton,
  ScanNeedsConnection,
  Viewfinder,
} from "./barcode-scanner";
import { EntryStep } from "./entry-step";
import { FromYourRecipes } from "./from-your-recipes";
import { OfferTiles } from "./offer-tiles";
import { LookingStep, ScanEntryStep } from "./scan-step";
import { StockFields } from "./stock-fields";
import { ToAddList } from "./to-add-list";

type Step = PantryAddStep & { detail?: string };
/** An asking row's step, and the view Back goes to. */
type Choose = { choose: string; back: "scanner" | null };
/** The step the panel opened at, which its content makes, as a step belongs to the list's household;
 * the scanner; the scan held for its step; or an asking row's. */
type ShownStep = Step | Choose | "start" | "scanner" | "held" | null;

const isChoose = (step: ShownStep): step is Choose =>
  typeof step === "object" && step !== null && "choose" in step;

/**
 * Add to pantry: one text field over the "to add" list and the foods on offer. Nothing reaches the
 * Pantry until Add, which also adds a typed text as typed, resolved by the server.
 */
export function AddToPantryPanel({
  items,
  open,
  start = null,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  open: boolean;
  start?: PantryAddStart | null;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [step, setStep] = useState<ShownStep>(null);
  const foodStep =
    step === "start" ? start : typeof step === "object" && !isChoose(step) ? step : null;
  const stepFood = foodStep?.food;
  const [scanTitle, setScanTitle] = useState("");
  const [wasOpen, setWasOpen] = useState(false);
  const [opening, setOpening] = useState(0);

  // Each opening starts on the list, or on the step it was asked for, with content of its own: one
  // made while the last closes would otherwise keep that content.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOpening(opening + 1);
      setStep(start?.step ? "start" : null);
    }
  }

  const title =
    step === "scanner"
      ? t("scanBarcodes")
      : step === "held" || isChoose(step)
        ? scanTitle
        : stepFood
          ? foodDisplayName(stepFood, locale)
          : t("add");

  return (
    <Panel
      open={open}
      title={title}
      titleStart={
        step !== null ? (
          <Button
            isIconOnly
            aria-label={tActions("back")}
            className="rounded-full"
            size="sm"
            variant="tertiary"
            onPress={() => setStep(isChoose(step) ? step.back : null)}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Button>
        ) : null
      }
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <AddToPantryContent
        key={opening}
        items={items}
        start={start}
        step={step}
        onClose={onClose}
        onStep={setStep}
        onTitle={setScanTitle}
      />
    </Panel>
  );
}

/** The panel's content, mounted while it is open: each opening starts with an empty list. */
function AddToPantryContent({
  items,
  start,
  step,
  onStep,
  onTitle,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  start: PantryAddStart | null;
  step: ShownStep;
  onStep: (step: Exclude<ShownStep, "start">) => void;
  onTitle: (title: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const rules = useSpellingRules();
  const stockText = usePantryStockText();
  const adding = usePantryAddScreen(items, locale, rules, start);
  const { field, list } = adding;
  const { draft, setDraft, typed, known } = field;
  const { isOffline } = useConnectivity();
  const hasCamera = useHasCamera();
  const { matches } = usePantryCatalogue(
    typed,
    locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const [startStep] = useState(() => {
    const step = adding.startStep();

    return step && { ...step, detail: t("fromYourRecipes") };
  });
  const shown =
    step === "start" ? startStep : typeof step === "object" && !isChoose(step) ? step : null;
  const scanRow: ToAddRow | null =
    step === "held"
      ? list.held
      : isChoose(step)
        ? (list.rows.find((row) => row.key === step.choose) ?? null)
        : null;
  const scanStep = scanRow && adding.scanStep(scanRow);
  const [another, setAnother] = useState(false);
  const blank = draft.trim() === "";
  const fieldRef = useRef<HTMLInputElement>(null);
  const onList = step === null;
  const scanTitle =
    scanRow === null
      ? ""
      : scanRow.status === "food"
        ? foodDisplayName(scanRow.food, locale)
        : t(scanRow.status === "asking" ? "whichFood" : "lookingUp");
  const gone =
    (step === "held" || isChoose(step)) && scanStep === null && scanRow?.status !== "looking";

  // The field has the focus on opening and on coming back from a food's step.
  useEffect(() => {
    if (onList) fieldRef.current?.focus();
  }, [onList]);

  useEffect(() => onTitle(scanTitle), [onTitle, scanTitle]);

  // A held scan lives only on its step; a step whose row went (a household switch) goes back.
  useEffect(() => {
    if (list.held && step !== "held") list.drop();
    if (gone) onStep(null);
  });

  useIngredientIcons([
    ...known.map((food) => food.entries[0]!.ingredientId),
    ...[...list.rows, ...(list.held ? [list.held] : [])].flatMap((row) =>
      row.status === "food" && typeof row.food !== "string" ? [row.food.ingredientId] : []
    ),
    ...(shown && typeof shown.food !== "string" ? [shown.food.ingredientId] : []),
  ]);

  if (shown) {
    return (
      <EntryStep
        detail={shown.detail}
        step={shown}
        onDone={(stock) => {
          if (adding.finish(shown, stock)) onStep(null);
        }}
      />
    );
  }

  if (step === "held" && scanRow?.status === "looking")
    return <LookingStep code={scanRow.code ?? ""} />;

  if (scanStep) {
    return (
      <ScanEntryStep
        key={`${scanStep.key}:${scanRow?.status}`}
        items={items}
        step={scanStep}
        onDone={(stock, food) => {
          if (adding.finishScan(scanStep, stock, food)) onStep(isChoose(step) ? step.back : null);
        }}
      />
    );
  }

  if (gone) return null;

  // A pick empties a typed field, which takes the pressed tile with it.
  const toggle = (food: string | PickedFood) => {
    adding.toggle(food);
    if (!blank) fieldRef.current?.focus();
  };
  const add = () => {
    const saved = adding.add(matches);

    if (!saved) return;
    if (another || saved.left) {
      if (step === null) fieldRef.current?.focus();
    } else onClose();
  };
  const offers = blank
    ? []
    : pantryOffers(
        { known, matches },
        {
          locale,
          say: (message, values) => t(message, values),
          stock: (food) => stockText.card(food).stock,
        }
      );
  const isAdded = (food: string | PickedFood) => list.rowOf(food) !== undefined;
  const toAddList = (back: "scanner" | null) => (
    <ToAddList
      rows={list.rows}
      onChoose={(row) => onStep({ choose: row.key, back })}
      onOpen={(row) => onStep(adding.rowStep(row))}
      onRemove={(row) => {
        list.remove(row.key);
        if (back === null) fieldRef.current?.focus();
      }}
    />
  );
  const footer = (
    <Panel.Footer>
      <ActionButtonGroup
        start={
          <UiSwitch
            data-testid="pantry-add-another"
            isSelected={another}
            onValueChange={setAnother}
          >
            <AddAnotherLabel />
          </UiSwitch>
        }
      >
        <ActionButton
          action={step === "scanner" ? "save" : "add"}
          data-testid="add-pantry-ingredient"
          isDisabled={!adding.canAdd}
          onPress={add}
        >
          {step === "scanner" ? tActions("save") : t("add")}
        </ActionButton>
      </ActionButtonGroup>
    </Panel.Footer>
  );

  if (step === "scanner") {
    return (
      <>
        <Panel.Body sections data-testid="pantry-scanner">
          <Viewfinder
            active
            offline={isOffline}
            onScan={(codes) => {
              if (adding.scanned(codes, another)) onStep("held");
            }}
          />
          {toAddList("scanner")}
          <ScanResults rows={list.rows} />
          <OpenFoodFactsCredit />
        </Panel.Body>
        {footer}
      </>
    );
  }

  return (
    <>
      <Panel.Body sections data-testid="add-to-pantry-panel">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <TextField
              aria-label={t("fieldLabel")}
              className="min-w-0 flex-1"
              value={draft}
              onChange={setDraft}
            >
              <InputGroup className="h-12" variant="secondary">
                <InputGroup.Prefix className="pl-4">
                  <MagnifyingGlassIcon aria-hidden className="text-muted size-5" />
                </InputGroup.Prefix>
                <InputGroup.Input
                  ref={fieldRef}
                  data-testid="pantry-name"
                  maxLength={PANTRY_INGREDIENT_NAME_MAX_LENGTH}
                  placeholder={t("fieldPlaceholder")}
                  style={FIELD_STYLE}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      add();
                    }
                  }}
                />
              </InputGroup>
            </TextField>
            {hasCamera ? (
              <ScanButton offline={isOffline} onPress={() => onStep("scanner")} />
            ) : null}
          </div>
          {hasCamera && isOffline ? <ScanNeedsConnection className="ps-1" /> : null}
        </div>

        {blank ? (
          <>
            {toAddList(null)}
            <FromYourRecipes
              inPanel
              isAdded={isAdded}
              items={items}
              onOpen={(food) => onStep({ ...adding.stepFor(food), detail: t("fromYourRecipes") })}
              onToggle={toggle}
            />
          </>
        ) : (
          <>
            <OfferTiles
              isAdded={isAdded}
              offers={offers}
              onOpen={(food, stepDetail) => onStep({ ...adding.stepFor(food), detail: stepDetail })}
              onToggle={toggle}
            />
            <StockFields
              amount={field.amount}
              expiryDate={field.expiryDate}
              unit={field.unit}
              onChange={field.setStock}
            />
          </>
        )}
      </Panel.Body>
      {footer}
    </>
  );
}

/** Each scan's result, said once to a screen reader: its food, or "Which food is this?". */
function ScanResults({ rows }: { rows: readonly ToAddRow[] }) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const settled = rows.filter((row) => row.code !== null && row.status !== "looking");
  const [said, setSaid] = useState(() => settled.map((row) => ({ key: row.key, words: "" })));
  const fresh = settled.filter((row) => !said.some((one) => one.key === row.key));

  if (fresh.length > 0) {
    setSaid([
      ...said,
      ...fresh.map((row) => ({
        key: row.key,
        words: row.status === "food" ? foodDisplayName(row.food, locale) : t("whichFood"),
      })),
    ]);
  }

  return (
    <div aria-live="polite" className="sr-only">
      {said.map((one) => (one.words ? <p key={one.key}>{one.words}</p> : null))}
    </div>
  );
}

function AddAnotherLabel() {
  const t = useTranslations("groceries.panel");

  return <span className="text-sm">{t("addAnother")}</span>;
}
