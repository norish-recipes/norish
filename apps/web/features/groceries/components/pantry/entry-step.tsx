"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { useLocale, useTranslations } from "next-intl";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { FoodIcon } from "./food-tile";
import { StockFields } from "./stock-fields";

/** A food's amount, unit and Expiry Date before it is on the "to add" list, or while it is. A scan
 * that asks for its food has the food field on top (`top`); `footnote` is one quiet line under it. */
export function EntryStep({
  step,
  detail,
  top,
  footnote,
  isReady = true,
  onDone,
}: {
  step: { food: string | PickedFood | null; initial: PantryStock };
  detail?: string;
  top?: ReactNode;
  footnote?: ReactNode;
  isReady?: boolean;
  onDone: (stock: PantryStock) => void;
}) {
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const [stock, setStock] = useState(step.initial);
  const { food } = step;

  return (
    <>
      <Panel.Body sections data-testid="pantry-entry-step">
        {top ??
          (food === null ? null : (
            <div className="bg-default flex items-center gap-3 rounded-2xl p-4">
              <FoodIcon food={food} />
              <div className="min-w-0">
                <p className="font-semibold break-words">{foodDisplayName(food, locale)}</p>
                {detail ? <p className="text-muted text-sm">{detail}</p> : null}
              </div>
            </div>
          ))}
        <StockFields {...stock} onChange={(given) => setStock((held) => ({ ...held, ...given }))} />
        {footnote}
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton
            action="done"
            isDisabled={!isReady || !isHoldablePantryAmount(stock.amount)}
            onPress={() => onDone(stock)}
          >
            {tActions("done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
