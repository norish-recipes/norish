"use client";

import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { useExpiryText } from "@/hooks/use-expiry-text";
import { useLastShown } from "@/hooks/use-last-shown";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { TrashIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFood, PantryStock } from "@norish/shared/lib/pantry";
import {
  isUnsyncedPantryItem,
  usePantryFoodDraft,
  usePantryMutations,
} from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { isHoldablePantryAmount, pantryStock } from "@norish/shared/lib/pantry";

import { StockFields } from "./stock-fields";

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
    <div className="flex min-h-12 items-center justify-between gap-3 py-1" data-testid={testId}>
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

/** A kept food: its entries, whether it stays in the Pantry and in groceries; Save applies all. */
export function PantryFoodPanel({
  food,
  open,
  restock = false,
  onClose,
}: {
  food: PantryFood | null;
  open: boolean;
  /** Opens on restocking a run-out food. */
  restock?: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  // The last food stays on screen while the panel slides away, or after Save takes it out.
  const shown = useLastShown(food);
  // Each opening is a fresh draft, though the content outlives the slide-away.
  const [opening, setOpening] = useState({ open, count: 0 });

  if (open !== opening.open) setOpening({ open, count: opening.count + (open ? 1 : 0) });

  if (!shown) return null;

  return (
    <Panel
      // Another food is another panel: its draft starts from that food.
      key={shown.key}
      open={open}
      title={ingredientDisplayName(shown.entries[0]!, locale)}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <PantryFoodContent
        key={opening.count}
        food={shown}
        locale={locale}
        restock={restock}
        onClose={onClose}
      />
    </Panel>
  );
}

/** What the content shows: the food, one entry being edited, or the restock of a run-out food. */
type View = { kind: "food" } | { kind: "edit"; id: string } | { kind: "restock" };

/** The panel's content, mounted while it is open: each opening is a fresh draft. */
function PantryFoodContent({
  food,
  locale,
  restock,
  onClose,
}: {
  food: PantryFood;
  locale: string;
  restock: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const tActions = useTranslations("common.actions");
  const [first] = food.entries;
  const draft = usePantryFoodDraft(first!, locale, food.entries);
  const { addPantryIngredient } = usePantryMutations();
  const { formatAmountUnit } = useUnitFormatter();
  const [view, setView] = useState<View>(restock ? { kind: "restock" } : { kind: "food" });
  const name = ingredientDisplayName(first!, locale);
  const editing = view.kind === "edit" ? food.entries.find((entry) => entry.id === view.id) : null;
  const toFood = () => setView({ kind: "food" });

  if (editing) {
    return (
      <StockForm
        action="done"
        initial={draft.asEdited(editing)}
        label={tActions("done")}
        onCancel={toFood}
        onSubmit={(stock) => {
          draft.setEdit(editing, stock);
          toFood();
        }}
      />
    );
  }

  // A housemate restocking the food meanwhile leaves nothing to restock.
  if (view.kind === "restock" && first!.runOut) {
    return (
      <StockForm
        action="add"
        initial={{ ...first!, expiryDate: null }}
        label={t("restock")}
        onCancel={toFood}
        onSubmit={(stock) => {
          const { ingredientId, localeNames, ancestorIds } = first!;

          void addPantryIngredient(
            { ingredientId, name: first!.name, localeNames, ancestorIds },
            name,
            stock
          );
          onClose();
        }}
      />
    );
  }

  const amount = formatAmountUnit(first!.amount, first!.unit);

  return (
    <>
      <Panel.Body sections data-testid="pantry-food-panel">
        {first!.runOut ? (
          <div className="flex min-h-12 items-center justify-between gap-3">
            <div>
              <p className="font-medium">{t("runOut")}</p>
              {amount ? <p className="text-muted text-sm">{t("lastHad", { amount })}</p> : null}
            </div>
            <ActionButton action="add" onPress={() => setView({ kind: "restock" })}>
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
                  onEdit={() => setView({ kind: "edit", id: entry.id })}
                  onUsed={(used) => draft.setUsed(entry.id, used)}
                />
              ))}
            </ul>
            {draft.runsOut ? (
              <p className="text-muted text-sm">{t("savingRunsOut", { name })}</p>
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

/** One entry: its amount and date, edit, and Used or Thrown away, which wait for Save with Undo. */
function EntryRow({
  entry,
  used,
  onEdit,
  onUsed,
}: {
  entry: PantryIngredientDto;
  used: boolean;
  onEdit: () => void;
  onUsed: (used: boolean) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const { formatAmountUnit } = useUnitFormatter();
  const expiryText = useExpiryText();
  const amount = formatAmountUnit(entry.amount, entry.unit);
  const expiry = entry.expiryDate ? expiryText(entry.expiryDate) : null;
  const gone = t(expiry?.expired ? "thrownAway" : "used");

  return (
    <li className="flex min-h-14 items-center gap-2 py-2" data-testid="pantry-entry">
      <div className="min-w-0 flex-1">
        {amount ? <p className="font-medium">{amount}</p> : null}
        {used ? (
          <p className="text-sm">{gone}</p>
        ) : (
          <p className={`text-sm ${expiry?.className ?? "text-muted"}`}>
            {expiry?.text ?? t("noDate")}
          </p>
        )}
      </div>
      {used ? (
        <ActionButton action="undo" variant="tertiary" onPress={() => onUsed(false)}>
          {t("undo")}
        </ActionButton>
      ) : isUnsyncedPantryItem(entry) ? null : (
        <>
          <IconActionButton
            action="edit"
            label={t("editEntry", { entry: amount || expiry?.text || t("noDate") })}
            onPress={onEdit}
          />
          <ActionButton
            action="done"
            icon={expiry?.expired ? TrashIcon : undefined}
            variant="tertiary"
            onPress={() => onUsed(true)}
          >
            {gone}
          </ActionButton>
        </>
      )}
    </li>
  );
}

/** An entry's three fields with Cancel and one confirm. */
function StockForm({
  initial,
  action,
  label,
  onCancel,
  onSubmit,
}: {
  initial: PantryStock;
  action: "add" | "done";
  label: string;
  onCancel: () => void;
  onSubmit: (stock: PantryStock) => void;
}) {
  const tActions = useTranslations("common.actions");
  const [stock, setStock] = useState(() => pantryStock(initial));

  return (
    <>
      <Panel.Body data-testid="pantry-entry-form">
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
            action={action}
            isDisabled={!isHoldablePantryAmount(stock.amount)}
            onPress={() => onSubmit(stock)}
          >
            {label}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
