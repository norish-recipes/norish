"use client";

import type { ReactNode } from "react";
import { ActionButton, IconActionButton } from "@/components/shared/action-button";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { TrashIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import type { PantryIngredientDto } from "@norish/shared/contracts";

/** An entry's amount with its date, or what happened to it, and the buttons for it. */
function EntryLine({
  entry,
  gone,
  onEdit,
  children,
}: {
  entry: PantryIngredientDto;
  /** What Save does with it ("Used"), in the date's place. */
  gone?: string;
  onEdit?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("groceries.pantry");
  const { amount, expiry } = usePantryStockText().entry(entry);

  return (
    <li className="flex min-h-14 items-center gap-2 py-2" data-testid="pantry-entry">
      <div className="min-w-0 flex-1">
        {amount ? <p className="font-medium">{amount}</p> : null}
        <p className={`text-sm ${gone ? "" : EXPIRY_TONE_CLASS[expiry.tone]}`}>
          {gone ?? expiry.text}
        </p>
      </div>
      {onEdit ? (
        <IconActionButton
          action="edit"
          label={t("editEntry", { entry: amount || expiry.text })}
          onPress={onEdit}
        />
      ) : null}
      {children}
    </li>
  );
}

function UndoButton({ onPress }: { onPress: () => void }) {
  const t = useTranslations("groceries.pantry");

  return (
    <ActionButton action="undo" variant="tertiary" onPress={onPress}>
      {t("undo")}
    </ActionButton>
  );
}

/** One entry: edit, and Used or Thrown away, which wait for Save with Undo. */
export function EntryRow({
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
  const expired = usePantryStockText().entry(entry).expiry.tone === "expired";
  const gone = t(expired ? "thrownAway" : "used");

  if (used) {
    return (
      <EntryLine entry={entry} gone={gone}>
        <UndoButton onPress={() => onUsed(false)} />
      </EntryLine>
    );
  }

  return (
    <EntryLine entry={entry} onEdit={onEdit}>
      <ActionButton
        action="done"
        icon={expired ? TrashIcon : undefined}
        variant="tertiary"
        onPress={() => onUsed(true)}
      >
        {gone}
      </ActionButton>
    </EntryLine>
  );
}

/** The entry a run-out food is restocked with on Save, with Undo. */
export function RestockRow({
  entry,
  onEdit,
  onUndo,
}: {
  entry: PantryIngredientDto;
  onEdit: () => void;
  onUndo: () => void;
}) {
  return (
    <EntryLine entry={entry} onEdit={onEdit}>
      <UndoButton onPress={onUndo} />
    </EntryLine>
  );
}
