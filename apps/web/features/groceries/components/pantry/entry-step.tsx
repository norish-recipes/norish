"use client";

import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { useLocale, useTranslations } from "next-intl";

import type { PantryAddStep } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { StockFields } from "./stock-fields";

/** A food's amount, unit and Expiry Date before it is on the "to add" list, or while it is. */
export function EntryStep({
  step,
  detail,
  onDone,
}: {
  step: PantryAddStep;
  detail?: string;
  onDone: (stock: PantryStock) => void;
}) {
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [stock, setStock] = useState(step.initial);
  const { food } = step;

  return (
    <>
      <Panel.Body sections data-testid="pantry-entry-step">
        <div className="bg-surface-secondary flex items-center gap-3 rounded-2xl p-4">
          <IngredientIcon placeholder {...(typeof food === "string" ? { src: null } : food)} />
          <div className="min-w-0">
            <p className="font-semibold break-words">
              {typeof food === "string" ? food : ingredientDisplayName(food, locale)}
            </p>
            {detail ? <p className="text-muted text-sm">{detail}</p> : null}
          </div>
        </div>
        <StockFields {...stock} onChange={(given) => setStock((held) => ({ ...held, ...given }))} />
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton
            action="done"
            isDisabled={!isHoldablePantryAmount(stock.amount)}
            onPress={() => onDone(stock)}
          >
            {tActions("done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
