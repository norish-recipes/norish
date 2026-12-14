"use client";

import { useEffect, useRef } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import Panel from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { CheckIcon, MagnifyingGlassIcon } from "@heroicons/react/16/solid";
import { InputGroup, TextField } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { useSpellingRules } from "@norish/shared-react/config";
import { usePantryField } from "@norish/shared-react/groceries";
import { useIngredientIcons, usePantryCatalogue } from "@norish/shared-react/ingredients";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { pantryFoods } from "@norish/shared/lib/pantry";

import { FromYourRecipes } from "./from-your-recipes";
import { StockFields } from "./stock-fields";

/**
 * Add to pantry: one text field, with amount, unit and date below it filled in from the text.
 * Enter adds the text as typed, resolved by the server; picking a catalogue food adds that food.
 */
export function AddToPantryPanel({
  items,
  open,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");

  return (
    <Panel
      open={open}
      title={t("add")}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <AddToPantryContent items={items} onClose={onClose} />
    </Panel>
  );
}

/** The panel's content, mounted while it is open: each opening starts blank. */
function AddToPantryContent({
  items,
  onClose,
}: {
  items: readonly PantryIngredientDto[];
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const rules = useSpellingRules();
  const field = usePantryField(items, locale, rules);
  const { draft, setDraft, typed, canAdd } = field;
  const keptIds = new Set(items.map((item) => item.ingredientId));
  const { matches } = usePantryCatalogue(typed, locale, keptIds);
  const named = new Set(field.named);
  const known = pantryFoods(items, locale, rules).filter((food) =>
    food.entries.some((entry) => named.has(entry))
  );
  const blank = draft.trim() === "";
  const fieldRef = useRef<HTMLInputElement>(null);

  // Opening the panel is the ask to type a food; the content mounts afresh on every open.
  useEffect(() => fieldRef.current?.focus(), []);

  useIngredientIcons(known.map((food) => food.entries[0]!.ingredientId));

  // A typed text goes as typed; until the server answers it is shown as these matches read it.
  const keep = (food: Parameters<typeof field.keep>[0]) => {
    if (field.keep(food, matches)) onClose();
  };
  const addTyped = () => {
    if (canAdd) keep(typed);
  };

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
                  addTyped();
                }
              }}
            />
          </InputGroup>
        </TextField>

        {blank ? (
          <FromYourRecipes alwaysOpen items={items} onKeep={field.keepPlain} />
        ) : (
          <>
            {known.length > 0 || matches.length > 0 ? (
              <ul className="divide-border divide-y">
                {known.map((food) => {
                  const [entry] = food.entries;

                  return (
                    <li key={food.key} className="flex min-h-12 items-center gap-3 py-2">
                      <IngredientIcon ingredientId={entry!.ingredientId} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {ingredientDisplayName(entry!, locale)}
                        </p>
                        <p className="text-muted text-sm">{t("alreadyKept")}</p>
                      </div>
                      <CheckIcon aria-hidden className="text-accent size-5 shrink-0" />
                    </li>
                  );
                })}
                {matches.map((food) => {
                  const name = ingredientDisplayName(food, locale);

                  return (
                    <li
                      key={food.id}
                      className="flex min-h-12 items-center gap-3 py-2"
                      data-catalogue-food={food.name}
                    >
                      <IngredientIcon src={food.icon ?? null} />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <IconActionButton
                        action="add"
                        className="shrink-0"
                        label={t("addFood", { name })}
                        size="sm"
                        variant="tertiary"
                        onPress={() =>
                          keep({
                            ingredientId: food.id,
                            name: food.name,
                            localeNames: food.localeNames,
                          })
                        }
                      />
                    </li>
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
      {blank ? null : (
        <Panel.Footer>
          <ActionButtonGroup>
            <ActionButton
              action="add"
              data-testid="add-pantry-ingredient"
              isDisabled={!canAdd}
              onPress={addTyped}
            >
              {t("add")}
            </ActionButton>
          </ActionButtonGroup>
        </Panel.Footer>
      )}
    </>
  );
}
