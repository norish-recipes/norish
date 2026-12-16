"use client";

import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { useTranslations } from "next-intl";

import type { PantryStock } from "@norish/shared/lib/pantry";
import { isHoldablePantryAmount, pantryStock } from "@norish/shared/lib/pantry";

import { StockFields } from "./stock-fields";

/** An entry's three fields with Cancel and Done: both lead back to the food, whose Save applies.
 * With `saves` its action is Save itself. */
export function StockForm({
  initial,
  saves = false,
  onCancel,
  onDone,
}: {
  initial: PantryStock;
  saves?: boolean;
  onCancel: () => void;
  onDone: (stock: PantryStock) => void;
}) {
  const tActions = useTranslations("common.actions");
  const [stock, setStock] = useState(() => pantryStock(initial));

  return (
    <>
      <Panel.Body>
        <StockFields {...stock} onChange={(given) => setStock((held) => ({ ...held, ...given }))} />
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup
          start={
            <ActionButton action="cancel" onPress={onCancel}>
              {tActions("cancel")}
            </ActionButton>
          }
        >
          <ActionButton
            action={saves ? "save" : "done"}
            data-testid={saves ? "pantry-food-save" : undefined}
            isDisabled={!isHoldablePantryAmount(stock.amount)}
            onPress={() => onDone(stock)}
          >
            {tActions(saves ? "save" : "done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
