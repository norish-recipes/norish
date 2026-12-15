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

import type { PantryAddStep, PickedFood } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { keptFood, usePantryAddScreen } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryStock } from "@norish/shared/lib/pantry";

import { EntryStep } from "./entry-step";
import { FoodTile, PANEL_TILES } from "./food-tile";
import { FromYourRecipes } from "./from-your-recipes";
import { StockFields } from "./stock-fields";
import { ToAddList } from "./to-add-list";

/** A food the panel opens with: at its entry step, or already on its "to add" list. */
export interface AddToPantryStart {
  food: PickedFood;
  step: boolean;
}

type Step = PantryAddStep & { detail?: string };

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
  start?: AddToPantryStart | null;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [step, setStep] = useState<Step | null>(null);
  const [wasOpen, setWasOpen] = useState(false);

  // Each opening starts on the list, or on the step it was asked for.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep(
        start?.step
          ? { food: start.food, initial: pantryStock({}), detail: t("fromYourRecipes") }
          : null
      );
    }
  }

  return (
    <Panel
      open={open}
      title={
        step
          ? typeof step.food === "string"
            ? step.food
            : ingredientDisplayName(step.food, locale)
          : t("add")
      }
      titleStart={
        step ? (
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
  start: AddToPantryStart | null;
  step: Step | null;
  onStep: (step: Step | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const rules = useSpellingRules();
  const stockText = usePantryStockText();
  const adding = usePantryAddScreen(items, locale, rules);
  const { field, list } = adding;
  const { draft, setDraft, typed, known } = field;
  const { matches } = usePantryCatalogue(
    typed,
    locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const [another, setAnother] = useState(false);
  const blank = draft.trim() === "";
  const fieldRef = useRef<HTMLInputElement>(null);
  const startedRef = useRef(false);
  const onList = step === null;

  // The field has the focus on opening and on coming back from a food's step.
  useEffect(() => {
    if (onList) fieldRef.current?.focus();
  }, [onList]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (start && !start.step) list.add(start.food);
  });

  const rows = list.rows.filter((row) => row.status === "food");

  useIngredientIcons([
    ...known.map((food) => food.entries[0]!.ingredientId),
    ...[...rows.map((row) => row.food), ...(step ? [step.food] : [])].flatMap((food) =>
      typeof food === "string" ? [] : [food.ingredientId]
    ),
  ]);

  if (step) {
    return (
      <EntryStep
        detail={step.detail}
        step={step}
        onDone={(stock) => {
          if (adding.finish(step, stock)) onStep(null);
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
  const tile = (food: string | PickedFood, detail: string, stepDetail?: string) => ({
    added: list.rowOf(food) !== undefined,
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
              isAdded={(food) => list.rowOf(food) !== undefined}
              items={items}
              onOpen={(food) => onStep({ ...adding.stepFor(food), detail: t("fromYourRecipes") })}
              onToggle={toggle}
            />
          </>
        ) : (
          <>
            {known.length > 0 || matches.length > 0 ? (
              <ul className={PANEL_TILES}>
                {known.map((food) => {
                  const entry = food.entries[0]!;
                  const { stock } = stockText.card(food);

                  return (
                    <FoodTile
                      key={food.key}
                      {...tile(keptFood(entry), stock, stock)}
                      data-kept-food={entry.name}
                      icon={{ ingredientId: entry.ingredientId }}
                      name={ingredientDisplayName(entry, locale)}
                    />
                  );
                })}
                {matches.map((food) => (
                  <FoodTile
                    key={food.id}
                    {...tile(
                      { ingredientId: food.id, name: food.name, localeNames: food.localeNames },
                      t("fromCatalogue")
                    )}
                    data-catalogue-food={food.name}
                    icon={{ src: food.icon ?? null }}
                    name={ingredientDisplayName(food, locale)}
                  />
                ))}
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
