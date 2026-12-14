import { useState } from "react";

import type { PantryStock } from "@norish/shared/lib/pantry";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";
import { typedNumber } from "@norish/shared/lib/typed-number";

/** A field's text over a parsed value: what is typed stays, until the value changes from outside. */
function useParsedText<T>(
  value: T,
  format: (value: T) => string,
  parse: (text: string) => T,
  onChange: (value: T) => void
) {
  const [held, setHeld] = useState(() => ({ value, text: format(value) }));

  if (!Object.is(held.value, value)) setHeld({ value, text: format(value) });

  const type = (text: string) => {
    const next = parse(text);

    setHeld({ value: next, text });
    onChange(next);
  };

  return [held.text, type] as const;
}

/** An entry's amount and unit fields: each one's text, what typing in it changes, and whether the
 * amount is one an entry can hold. */
export function useStockText(
  { amount, unit }: PantryStock,
  onChange: (stock: Partial<PantryStock>) => void,
  locale: string,
  formatUnit: (unit: string) => string
) {
  const decimal = new Intl.NumberFormat(locale, {
    numberingSystem: "latn",
    useGrouping: false,
    maximumFractionDigits: 3,
  });
  const [amountText, setAmountText] = useParsedText(
    amount,
    (value) => (value === null || Number.isNaN(value) ? "" : decimal.format(value)),
    (text) => (text.trim() ? typedNumber(text) : null),
    (value) => onChange({ amount: value })
  );
  const [unitText, setUnitText] = useParsedText(
    unit,
    (value) => (value ? formatUnit(value) : ""),
    (text) => text.trim() || null,
    (value) => onChange({ unit: value })
  );

  return {
    amountText,
    setAmountText,
    amountInvalid: !isHoldablePantryAmount(amount),
    unitText,
    setUnitText,
  };
}
