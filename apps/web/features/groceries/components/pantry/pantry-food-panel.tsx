"use client";

import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton, ActionButtonGroup } from "@/components/shared/action-button";
import { useLastShown } from "@/hooks/use-last-shown";
import { useLocale, useTranslations } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { usePantryFoodDraft } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

/** A row's state and the one button that flips it: Remove while it holds, Add once it doesn't. */
function StateRow({
  on,
  label,
  offLabel,
  testId,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  offLabel: string;
  testId: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const tActions = useTranslations("common.actions");

  return (
    <div className="flex min-h-10 items-center justify-between gap-3" data-testid={testId}>
      <span className="font-medium">{on ? label : offLabel}</span>
      <ActionButton
        action={on ? "remove" : "add"}
        isDisabled={disabled}
        variant={on ? undefined : "tertiary"}
        onPress={() => onChange(!on)}
      >
        {tActions(on ? "remove" : "add")}
      </ActionButton>
    </div>
  );
}

/** A kept food: whether it stays in the Pantry and in groceries; Save applies both. */
export function PantryFoodPanel({
  item,
  open,
  onClose,
}: {
  item: PantryIngredientDto | null;
  open: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  // The last food stays on screen while the panel slides away, or after Save takes it out.
  const shown = useLastShown(item);
  // Each opening is a fresh draft, though the content outlives the slide-away.
  const [opening, setOpening] = useState({ open, count: 0 });

  if (open !== opening.open) setOpening({ open, count: opening.count + (open ? 1 : 0) });

  if (!shown) return null;

  return (
    <Panel
      // Another food is another panel: its draft starts from that food.
      key={shown.id}
      open={open}
      title={ingredientDisplayName(shown, locale)}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <PantryFoodContent key={opening.count} item={shown} locale={locale} onClose={onClose} />
    </Panel>
  );
}

/** The panel's content, mounted while it is open: each opening is a fresh draft. */
function PantryFoodContent({
  item,
  locale,
  onClose,
}: {
  item: PantryIngredientDto;
  locale: string;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const draft = usePantryFoodDraft(item, locale);

  return (
    <>
      <Panel.Body data-testid="pantry-food-panel">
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
