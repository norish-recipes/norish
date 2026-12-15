"use client";

import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";
import { Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PantryFood } from "@norish/shared/lib/pantry";
import { foldName } from "@norish/shared/lib/fold-name";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { PutOnTheList } from "./put-on-the-list";

// A run-out card is the grey of a tertiary button, so on it the buttons take the other cards' ground.
export const ON_GREY =
  "[--button-bg:var(--surface)] [--button-bg-hover:var(--surface-hover)] [--button-bg-pressed:var(--surface-hover)]";

/** One kept food: its soonest entry and how many more. The whole card opens it, where it can open. */
export function PantryCard({
  food,
  onList,
  onPut,
  onOpen,
  onRestock,
}: {
  food: PantryFood;
  onList: boolean;
  onPut: () => void;
  onOpen?: () => void;
  onRestock: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { card, spoken } = usePantryStockText();
  const { stock, expiry, label } = card(food);
  const { name, ingredientId, runOut } = food.entries[0]!;
  const shownName = ingredientDisplayName(food.entries[0]!, locale);
  const nameClass = `mt-2 text-start font-semibold break-words ${runOut ? "text-muted" : ""}`;

  return (
    <li
      className={`relative flex min-h-40 min-w-0 flex-col rounded-3xl p-4 ${runOut ? "bg-default" : "bg-surface"}`}
      data-pantry-ingredient={foldName(name)}
    >
      <div className="flex min-h-9 items-start justify-between gap-2">
        <IngredientIcon ingredientId={ingredientId} />
        <div className="relative z-10 ms-auto">
          <PutOnTheList
            className={runOut ? ON_GREY : undefined}
            name={shownName}
            onPut={onPut}
            onTheList={onList}
          />
        </div>
      </div>
      {onOpen ? (
        <button
          aria-label={label}
          className={`after:focus-visible:ring-accent cursor-[var(--cursor-interactive)] outline-none after:absolute after:inset-0 after:rounded-3xl after:focus-visible:ring-2 ${nameClass}`}
          type="button"
          onClick={onOpen}
        >
          {shownName}
        </button>
      ) : (
        <p className={nameClass}>{shownName}</p>
      )}
      {stock ? <p className="text-muted text-sm">{stock}</p> : null}
      {runOut ? (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-muted text-sm font-semibold">{t("runOut")}</span>
          <Button
            aria-label={spoken(t("restock"), shownName)}
            className={`relative z-10 ${ON_GREY}`}
            size="sm"
            variant="tertiary"
            onPress={onRestock}
          >
            {t("restock")}
          </Button>
        </div>
      ) : expiry ? (
        <p className={`mt-auto pt-2 text-sm ${EXPIRY_TONE_CLASS[expiry.tone]}`}>{expiry.text}</p>
      ) : null}
    </li>
  );
}
