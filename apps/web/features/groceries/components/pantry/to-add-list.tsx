"use client";

import { IconActionButton } from "@/components/shared/action-button";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { CalendarIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import type { ToAddRow } from "@norish/shared-react/groceries";
import { foodDisplayName } from "@norish/shared/lib/ingredient-names";

import { FoodIcon } from "./food-tile";

type FoodRow = Extract<ToAddRow, { status: "food" }>;

/** The foods waiting for Add, each with its amount and a date chip; a row opens to be corrected. */
export function ToAddList({
  rows,
  onOpen,
  onRemove,
}: {
  rows: readonly FoodRow[];
  onOpen: (row: FoodRow) => void;
  onRemove: (row: FoodRow) => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { entry, longDate, shortDate, spoken } = usePantryStockText();

  if (rows.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted text-xs font-semibold tracking-wide uppercase">{t("toAdd")}</h2>
      <ul className="bg-default divide-border divide-y rounded-2xl">
        {rows.map((row) => {
          const { food } = row;
          const name = foodDisplayName(food, locale);
          const { amount } = entry({ ...row, runOut: false });
          const date = row.expiryDate ? longDate(row.expiryDate) : null;

          return (
            <li key={row.key} className="flex items-center gap-1 pe-2" data-pantry-to-add={name}>
              <button
                aria-label={t("editEntry", { entry: spoken(name, amount, date ?? "") })}
                className="focus-visible:ring-accent flex min-h-14 min-w-0 flex-1 cursor-[var(--cursor-interactive)] items-center gap-3 rounded-2xl py-2 ps-3 text-start outline-none focus-visible:ring-2"
                type="button"
                onClick={() => onOpen(row)}
              >
                <FoodIcon food={food} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words">{name}</span>
                  {amount ? <span className="text-muted block text-sm">{amount}</span> : null}
                </span>
                <span
                  className={`flex max-w-1/2 items-center gap-1.5 rounded-2xl px-3 py-1 text-sm ${
                    date
                      ? "bg-surface font-medium"
                      : "border-border text-muted border border-dashed"
                  }`}
                >
                  <CalendarIcon aria-hidden className="size-4 shrink-0" />
                  {row.expiryDate ? shortDate(row.expiryDate) : t("date")}
                </span>
              </button>
              <IconActionButton
                action="dismiss"
                className="shrink-0"
                label={t("dontAdd", { name })}
                size="sm"
                variant="ghost"
                onPress={() => onRemove(row)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
