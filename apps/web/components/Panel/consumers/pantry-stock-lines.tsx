"use client";

import { EXPIRY_TONE_CLASS, usePantryStockText } from "@/hooks/use-pantry-stock-text";

import type { PantryIngredientDto } from "@norish/shared/contracts";

/** Under a line in the Pantry: the amount and date of each entry, where one says either. */
export function PantryStockLines({ entries }: { entries: readonly PantryIngredientDto[] }) {
  const { line } = usePantryStockText();

  if (entries.every((entry) => entry.amount === null && entry.expiryDate === null)) return null;

  return (
    <span className="text-muted flex w-full flex-col text-sm" data-testid="pantry-stock">
      {entries.map((entry) => {
        const { before, expiry } = line(entry);

        return (
          <span key={entry.id}>
            {before}
            <span className={EXPIRY_TONE_CLASS[expiry.tone]}>{expiry.text}</span>
          </span>
        );
      })}
    </span>
  );
}
