"use client";

import { IngredientIcon } from "@/components/ingredients/ingredient-icon";
import { useExpiryText } from "@/hooks/use-expiry-text";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Button } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { PantryFood } from "@norish/shared/lib/pantry";
import { isUnsyncedPantryItem } from "@norish/shared-react/groceries";
import { foldName } from "@norish/shared/lib/fold-name";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { PutOnTheList } from "./put-on-the-list";

/** One kept food: its soonest entry and how many more. The whole card opens it. */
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
  onOpen: () => void;
  onRestock: () => void;
}) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { formatAmountUnit } = useUnitFormatter();
  const expiryText = useExpiryText();
  const [entry, ...others] = food.entries;
  const name = ingredientDisplayName(entry!, locale);
  const amount = formatAmountUnit(entry!.amount, entry!.unit);
  const expiry = entry!.expiryDate ? expiryText(entry!.expiryDate) : null;
  // Added offline, a food opens nothing until its add syncs.
  const openable = food.entries.some((one) => !isUnsyncedPantryItem(one));
  const stock = entry!.runOut
    ? amount && t("had", { amount })
    : [amount, others.length > 0 && t("more", { count: others.length })]
        .filter(Boolean)
        .join(" · ");

  return (
    <li
      className={`relative flex min-h-40 min-w-0 flex-col rounded-3xl p-4 ${entry!.runOut ? "bg-default" : "bg-surface"}`}
      data-pantry-ingredient={foldName(entry!.name)}
    >
      <div className="flex min-h-9 items-start justify-between gap-2">
        <IngredientIcon ingredientId={entry!.ingredientId} />
        <div className="relative z-10 ms-auto">
          <PutOnTheList onPut={onPut} onTheList={onList} />
        </div>
      </div>
      {openable ? (
        <button
          className={`after:focus-visible:ring-accent mt-2 cursor-[var(--cursor-interactive)] text-start font-semibold break-words outline-none after:absolute after:inset-0 after:rounded-3xl after:focus-visible:ring-2 ${entry!.runOut ? "text-muted" : ""}`}
          type="button"
          onClick={onOpen}
        >
          {name}
        </button>
      ) : (
        <span className="mt-2 font-semibold break-words">{name}</span>
      )}
      {stock ? <p className="text-muted text-sm">{stock}</p> : null}
      {entry!.runOut ? (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-muted text-sm font-semibold">{t("runOut")}</span>
          {openable ? (
            <Button className="relative z-10" size="sm" variant="tertiary" onPress={onRestock}>
              {t("restock")}
            </Button>
          ) : null}
        </div>
      ) : expiry ? (
        <p className={`mt-auto pt-2 text-sm ${expiry.className}`}>{expiry.text}</p>
      ) : null}
    </li>
  );
}
