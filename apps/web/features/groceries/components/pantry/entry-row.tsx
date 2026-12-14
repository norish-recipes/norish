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
  const { amount, expiry, name } = usePantryStockText().entry(entry);

  return (
    <li className="flex min-h-14 items-center gap-2 py-2" data-testid="pantry-entry">
      <div className="min-w-0 flex-1">
        {amount ? <p className="font-medium">{amount}</p> : null}
        <p className={`text-sm ${gone ? "" : EXPIRY_TONE_CLASS[expiry.tone]}`}>
          {gone ?? expiry.text}
        </p>
      </div>
      {onEdit ? (
        <IconActionButton action="edit" label={t("editEntry", { entry: name })} onPress={onEdit} />
      ) : null}
      {children}
    </li>
  );
}

/** An entry's button says which entry it is for, as two may hold the same amount. */
function useSpokenAction(entry: PantryIngredientDto) {
  const { entry: textOf, spoken } = usePantryStockText();

  return (label: string) => spoken(label, textOf(entry).name);
}

function UndoButton({ entry, onPress }: { entry: PantryIngredientDto; onPress: () => void }) {
  const t = useTranslations("groceries.pantry");
  const spokenAction = useSpokenAction(entry);

  return (
    <ActionButton
      action="undo"
      aria-label={spokenAction(t("undo"))}
      variant="tertiary"
      onPress={onPress}
    >
      {t("undo")}
    </ActionButton>
  );
}

/** One entry: edit, and Used or Thrown away, which wait for Save with Undo. */
export function EntryRow({
  entry,
  gone: goneWord,
  used,
  onEdit,
  onUsed,
}: {
  entry: PantryIngredientDto;
  /** What using it up is called: an expired entry is thrown away. */
  gone: "used" | "thrownAway";
  used: boolean;
  onEdit: () => void;
  onUsed: (used: boolean) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const spokenAction = useSpokenAction(entry);
  const gone = t(goneWord);

  if (used) {
    return (
      <EntryLine entry={entry} gone={gone}>
        <UndoButton entry={entry} onPress={() => onUsed(false)} />
      </EntryLine>
    );
  }

  return (
    <EntryLine entry={entry} onEdit={onEdit}>
      <ActionButton
        action="done"
        aria-label={spokenAction(gone)}
        icon={goneWord === "thrownAway" ? TrashIcon : undefined}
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
      <UndoButton entry={entry} onPress={onUndo} />
    </EntryLine>
  );
}
