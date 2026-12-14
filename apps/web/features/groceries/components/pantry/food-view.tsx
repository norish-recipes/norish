"use client";

import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useLocale, useTranslations } from "next-intl";

import type { usePantryFoodDraft } from "@norish/shared-react/groceries";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { EntryRow, RestockRow } from "./entry-row";
import { StateRow } from "./state-row";

/** A food's entries, or that it ran out, and whether it stays in the Pantry and in groceries. */
export function FoodView({
  food,
  draft,
  onEdit,
  onRestock,
  onClose,
}: {
  food: PantryFood;
  draft: ReturnType<typeof usePantryFoodDraft>;
  onEdit: (entry: PantryIngredientDto) => void;
  onRestock: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const { formatAmountUnit } = useUnitFormatter();
  const first = food.entries[0]!;
  const amount = formatAmountUnit(first.amount, first.unit);

  return (
    <>
      <Panel.Body sections data-testid="pantry-food-panel">
        {draft.restock ? (
          <ul>
            <RestockRow
              entry={{ ...first, ...draft.restock, runOut: false }}
              onEdit={onRestock}
              onUndo={() => draft.setRestock(null)}
            />
          </ul>
        ) : first.runOut ? (
          <div className="flex min-h-12 items-center justify-between gap-3">
            <div>
              <p className="font-medium">{t("runOut")}</p>
              {amount ? <p className="text-muted text-sm">{t("lastHad", { amount })}</p> : null}
            </div>
            <ActionButton action="add" onPress={onRestock}>
              {t("restock")}
            </ActionButton>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="divide-border divide-y">
              {food.entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={draft.asEdited(entry)}
                  used={draft.isUsed(entry.id)}
                  onEdit={() => onEdit(entry)}
                  onUsed={(used) => draft.setUsed(entry, used)}
                />
              ))}
            </ul>
            {draft.runsOut ? (
              <p className="text-muted text-sm">
                {t("savingRunsOut", { name: ingredientDisplayName(first, locale) })}
              </p>
            ) : null}
          </div>
        )}
        <div className="divide-border divide-y">
          <StateRow
            label={t("inYourPantry")}
            offLabel={t("notInYourPantry")}
            on={draft.keep}
            testId="pantry-food-keep"
            onChange={draft.setKeep}
          />
          <StateRow
            label={t("onTheList")}
            offLabel={t("notInGroceries")}
            on={draft.inGroceries}
            disabled={!draft.groceriesKnown}
            testId="pantry-food-groceries"
            onChange={draft.setInGroceries}
          />
        </div>
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton
            action="save"
            data-testid="pantry-food-save"
            isDisabled={!draft.dirty}
            onPress={() => {
              draft.save();
              onClose();
            }}
          >
            {tActions("save")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
