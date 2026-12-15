"use client";

import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { IconActionButton } from "@/components/shared/action-button";
import { usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { CalendarIcon } from "@heroicons/react/16/solid";
import { useLocale, useTranslations } from "next-intl";

import type { ToAddRow } from "@norish/shared-react/groceries";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

type FoodRow = Extract<ToAddRow, { status: "food" }>;

function writeDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`)
  );
}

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
  const { entry, spoken } = usePantryStockText();

  if (rows.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted text-xs font-semibold tracking-wide uppercase">{t("toAdd")}</h2>
      <ul className="bg-surface-secondary divide-border divide-y rounded-2xl">
        {rows.map((row) => {
          const { food } = row;
          const name = typeof food === "string" ? food : ingredientDisplayName(food, locale);
          const { amount } = entry({ ...row, runOut: false });
          const date = row.expiryDate ? writeDate(row.expiryDate, locale) : null;

          return (
            <li key={row.key} className="flex items-center gap-1 pe-2" data-pantry-to-add={name}>
              <button
                aria-label={t("editEntry", { entry: spoken(name, amount, date ?? "") })}
                className="focus-visible:ring-accent flex min-h-14 min-w-0 flex-1 cursor-[var(--cursor-interactive)] items-center gap-3 rounded-2xl py-2 ps-3 text-start outline-none focus-visible:ring-2"
                type="button"
                onClick={() => onOpen(row)}
              >
                <IngredientIcon
                  placeholder
                  {...(typeof food === "string" ? { src: null } : food)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words">{name}</span>
                  {amount ? <span className="text-muted block text-sm">{amount}</span> : null}
                </span>
                <span
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm ${
                    date
                      ? "bg-surface font-medium"
                      : "border-border text-muted border border-dashed"
                  }`}
                >
                  <CalendarIcon aria-hidden className="size-4" />
                  {date ?? t("date")}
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
