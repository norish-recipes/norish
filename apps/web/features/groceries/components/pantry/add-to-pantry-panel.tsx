"use client";

import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import UiSwitch from "@/components/shared/ui-switch";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { ChevronLeftIcon, MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { Button, InputGroup, TextField } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PantryAddStart, PantryAddStep, PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { pantryOffers, usePantryAddScreen } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

import { EntryStep } from "./entry-step";
import { FoodTile, PANEL_TILES } from "./food-tile";
import { FromYourRecipes } from "./from-your-recipes";
import { StockFields } from "./stock-fields";
import { ToAddList } from "./to-add-list";

type Step = PantryAddStep & { detail?: string };
/** The step the panel opened at, which its content makes, as a step belongs to the list's household. */
type ShownStep = Step | "start" | null;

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
  const stepFood = step === "start" ? start?.food : step?.food;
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

  return (
    <Panel
      open={open}
      title={stepFood ? foodDisplayName(stepFood, locale) : t("add")}
      titleStart={
        stepFood ? (
          <Button
            isIconOnly
            aria-label={tActions("back")}
            className="rounded-full"
            size="sm"
            variant="tertiary"
            onPress={() => setStep(null)}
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
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  start: PantryAddStart | null;
  step: ShownStep;
  onStep: (step: Step | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const rules = useSpellingRules();
  const stockText = usePantryStockText();
  const adding = usePantryAddScreen(items, locale, rules, start);
  const { field, list } = adding;
  const { draft, setDraft, typed, known } = field;
  const { matches } = usePantryCatalogue(
    typed,
    locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const [startStep] = useState(() => {
    const step = adding.startStep();

    return step && { ...step, detail: t("fromYourRecipes") };
  });
  const shown = step === "start" ? startStep : step;
  const [another, setAnother] = useState(false);
  const blank = draft.trim() === "";
  const fieldRef = useRef<HTMLInputElement>(null);
  const onList = shown === null;

  // The field has the focus on opening and on coming back from a food's step.
  useEffect(() => {
    if (onList) fieldRef.current?.focus();
  }, [onList]);

  const rows = list.rows.filter((row) => row.status === "food");

  useIngredientIcons([
    ...known.map((food) => food.entries[0]!.ingredientId),
    ...[...rows.map((row) => row.food), ...(shown ? [shown.food] : [])].flatMap((food) =>
      typeof food === "string" ? [] : [food.ingredientId]
    ),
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

  // A pick empties a typed field, which takes the pressed tile with it.
  const toggle = (food: string | PickedFood) => {
    adding.toggle(food);
    if (!blank) fieldRef.current?.focus();
  };
  const add = () => {
    const saved = adding.add(matches);

    if (!saved) return;
    if (another || saved.left) fieldRef.current?.focus();
    else onClose();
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
  const tile = (food: string | PickedFood, detail: string, stepDetail?: string) => ({
    added: isAdded(food),
    detail,
    onOpen: () => onStep({ ...adding.stepFor(food), detail: stepDetail }),
    onToggle: () => toggle(food),
  });

  return (
    <>
      <Panel.Body sections data-testid="add-to-pantry-panel">
        <TextField aria-label={t("fieldLabel")} value={draft} onChange={setDraft}>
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

        {blank ? (
          <>
            <ToAddList
              rows={rows}
              onOpen={(row) => onStep(adding.rowStep(row))}
              onRemove={(row) => {
                list.remove(row.key);
                fieldRef.current?.focus();
              }}
            />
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
            {offers.length > 0 ? (
              <ul className={PANEL_TILES}>
                {offers.map(({ key, kind, food, ingredientId, icon, name, detail, stepDetail }) => {
                  const stored = typeof food === "string" ? food : food.name;

                  return (
                    <FoodTile
                      key={key}
                      {...tile(food, detail, stepDetail)}
                      data-catalogue-food={kind === "match" ? stored : undefined}
                      data-kept-food={kind === "kept" ? stored : undefined}
                      icon={kind === "match" || !ingredientId ? { src: icon } : { ingredientId }}
                      name={name}
                    />
                  );
                })}
              </ul>
            ) : null}
            <StockFields
              amount={field.amount}
              expiryDate={field.expiryDate}
              unit={field.unit}
              onChange={field.setStock}
            />
          </>
        )}
      </Panel.Body>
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
            action="add"
            data-testid="add-pantry-ingredient"
            isDisabled={!adding.canAdd}
            onPress={add}
          >
            {t("add")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}

function AddAnotherLabel() {
  const t = useTranslations("groceries.panel");

  return <span className="text-sm">{t("addAnother")}</span>;
}
