"use client";

import type { ReactNode } from "react";
import { ToAddRowShell, ToAddSection } from "@/features/groceries/components/pantry/to-add-list";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { useTranslations } from "next-intl";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import type { StoreDto } from "@norish/shared/contracts";
import { useJustRead } from "@norish/shared-react/groceries";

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
  const justRead = useJustRead(lines);

  if (lines.length === 0 && children === null) return null;

  return (
    <ToAddSection>
      {lines.map((line) => {
        const { key, name, amount, unit } = line;
        const shownAmount = formatAmountUnit(amount, unit);

        return (
          <ToAddRowShell
            key={key}
            after={
              <RowStoreSelector
                automaticLabel={t("panel.autoDetectFromHistory")}
                label={t("mobile.store")}
                line={line}
                noneLabel={t("mobile.noStore")}
                stores={stores}
                onSelectionChange={(storeId) => onStore(line, storeId)}
              />
            }
            className={markNew && justRead(key) ? "just-read" : ""}
            data-grocery-to-add={name}
            label={t("pantry.editEntry", {
              entry: [shownAmount, name].filter(Boolean).join(" "),
            })}
            name={name}
            onOpen={() => onOpen(line)}
            onRemove={() => onRemove(line)}
          >
            <span className="min-w-0 ps-1 break-words">
              {shownAmount ? (
                <span className="text-accent-text font-medium">{shownAmount} </span>
              ) : null}
              {name}
            </span>
          </ToAddRowShell>
        );
      })}
      {children}
    </ToAddSection>
  );
}
