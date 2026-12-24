"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import {
  ActionButton,
  ActionButtonGroup,
  IconActionButton,
} from "@/components/shared/action-button";
import { ToAddSection, useJustRead } from "@/features/groceries/components/pantry/to-add-list";
import { FIELD_CLASS, FIELD_STYLE } from "@/features/groceries/lib/grocery-field";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Input } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import type { StoreDto } from "@norish/shared/contracts";

import { RowStoreSelector } from "./store-selector";

/** The groceries waiting for Add, each an amount, a name and its own Store; a row opens to be
 * corrected. `children` are the list's own last rows. */
export function GroceriesToAdd({
  lines,
  stores,
  markNew,
  onOpen,
  onRemove,
  onStore,
  children = null,
}: {
  lines: readonly GroceryToAdd[];
  stores: StoreDto[];
  /** Rows that come while it shows are green for a moment. */
  markNew: boolean;
  onOpen: (line: GroceryToAdd) => void;
  onRemove: (line: GroceryToAdd) => void;
  onStore: (line: GroceryToAdd, storeId: string | null) => void;
  children?: ReactNode;
}) {
  const t = useTranslations("groceries");
  const { formatAmountUnit } = useUnitFormatter();
  const justRead = useJustRead(lines, markNew);

  if (lines.length === 0 && children === null) return null;

  return (
    <ToAddSection>
      {lines.map((line) => {
        const { key, name, amount, unit, store } = line;
        const shownAmount = formatAmountUnit(amount, unit);

        return (
          <li
            key={key}
            className={`flex items-center gap-1 pe-2 first:rounded-t-2xl last:rounded-b-2xl ${justRead(key)}`}
            data-grocery-to-add={name}
          >
            <button
              aria-label={t("pantry.editEntry", {
                entry: [shownAmount, name].filter(Boolean).join(" "),
              })}
              className="focus-visible:ring-accent min-h-14 min-w-0 flex-1 cursor-[var(--cursor-interactive)] rounded-2xl px-4 py-2 text-start break-words outline-none focus-visible:ring-2"
              type="button"
              onClick={() => onOpen(line)}
            >
              {shownAmount ? (
                <span className="text-accent-text font-medium">{shownAmount} </span>
              ) : null}
              {name}
            </button>
            <RowStoreSelector
              automaticLabel={t("panel.autoDetectFromHistory")}
              label={t("mobile.store")}
              noneLabel={t("mobile.noStore")}
              store={store}
              stores={stores}
              onSelectionChange={(storeId) => onStore(line, storeId)}
            />
            <IconActionButton
              action="dismiss"
              className="shrink-0"
              label={t("pantry.dontAdd", { name })}
              size="sm"
              variant="ghost"
              onPress={() => onRemove(line)}
            />
          </li>
        );
      })}
      {children}
    </ToAddSection>
  );
}

/** A row's text to correct; `onDone` answers false where it names nothing to add. */
export function CorrectGrocery({
  text: first,
  onDone,
}: {
  text: string;
  onDone: (text: string) => boolean;
}) {
  const t = useTranslations("groceries");
  const tActions = useTranslations("common.actions");
  const [text, setText] = useState(first);
  const [refused, setRefused] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const done = () => setRefused(!onDone(text));

  useEffect(() => fieldRef.current?.focus(), []);

  return (
    <>
      <Panel.Body sections data-testid="correct-grocery">
        <Input
          ref={fieldRef}
          aria-invalid={refused}
          aria-label={t("mobile.itemLabel")}
          className={`${FIELD_CLASS} font-medium`}
          style={FIELD_STYLE}
          value={text}
          variant="secondary"
          onChange={(event) => {
            setText(event.target.value);
            setRefused(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            done();
          }}
        />
      </Panel.Body>
      <Panel.Footer>
        <ActionButtonGroup>
          <ActionButton action="done" isDisabled={!text.trim() || refused} onPress={done}>
            {tActions("done")}
          </ActionButton>
        </ActionButtonGroup>
      </Panel.Footer>
    </>
  );
}
