"use client";

import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { useLocale, useTranslations } from "next-intl";

import type { usePantryFoodView } from "@norish/shared-react/groceries";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { EntryRow, RestockRow } from "./entry-row";
import { StateRow } from "./state-row";

/** A food's entries, or that it ran out, and whether it stays in the Pantry and in groceries. */
export function FoodView({
  food,
  view: { draft, entries, restocked, runOut, restock },
  onClose,
}: {
  food: PantryFood;
  view: ReturnType<typeof usePantryFoodView>;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const locale = useLocale();
  const first = food.entries[0]!;
  const { amount } = usePantryStockText().entry(first);

  return (
    <>
      <Panel.Body sections data-testid="pantry-food-panel">
        {runOut ? (
          <div className="flex min-h-12 items-center justify-between gap-3">
            <div>
              <p className="font-medium">{t("runOut")}</p>
              {amount ? <p className="text-muted text-sm">{t("lastHad", { amount })}</p> : null}
            </div>
            <ActionButton action="add" onPress={restock}>
              {t("restock")}
            </ActionButton>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="divide-border divide-y">
              {entries.map(({ entry, used, gone, edit, setUsed }) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  gone={gone}
                  used={used}
                  onEdit={edit}
                  onUsed={setUsed}
                />
              ))}
              {restocked ? (
                <RestockRow
                  entry={restocked.entry}
                  onEdit={restocked.edit}
                  onUndo={restocked.undo}
                />
              ) : null}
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
