"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { ArrowsRightLeftIcon } from "@heroicons/react/16/solid";
import { Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { ToAddFood } from "@norish/shared-react/groceries";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";

import { StockFields } from "./stock-fields";

/** A food's amount, unit and Expiry Date before it is on the "to add" list, or while it is. A scan
 * that asks for its food has the food field on top (`top`), and one whose food can be changed a
 * Change button (`onChange`); `footnote` is quiet lines under it. */
export function EntryStep({
  step,
  detail,
  top,
  footnote,
  isReady = true,
  onChange,
  onDone,
}: {
  step: { food: ToAddFood | null; iconId: string | null; initial: PantryStock };
  detail?: string;
  top?: ReactNode;
  footnote?: ReactNode;
  isReady?: boolean;
  onChange?: () => void;
  onDone: (stock: PantryStock) => void;
}) {
  const t = useTranslations("groceries.pantry");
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
              <IngredientIcon placeholder ingredientId={step.iconId} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">{foodDisplayName(food, locale)}</p>
                {detail ? <p className="text-muted text-sm">{detail}</p> : null}
              </div>
              {onChange ? (
                <Button
                  className="bg-surface shrink-0"
                  size="sm"
                  variant="tertiary"
                  onPress={onChange}
                >
                  <ArrowsRightLeftIcon aria-hidden className="size-4" />
                  {t("change")}
                </Button>
              ) : null}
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
