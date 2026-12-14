"use client";

import { useState } from "react";
import { PanelDateField } from "@/components/shared/panel-date-field";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Input, Label, TextField } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { useLocale, useTranslations } from "next-intl";

import type { PantryStock } from "@norish/shared/lib/pantry";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";
import { typedNumber } from "@norish/shared/lib/typed-number";

/** A text field over a parsed value: what is typed stays, until the value changes from outside. */
function ParsedField<T>({
  label,
  name,
  value,
  format,
  parse,
  onChange,
  inputMode,
  isInvalid,
  placeholder,
}: {
  label: string;
  name: string;
  value: T;
  format: (value: T) => string;
  parse: (text: string) => T;
  onChange: (value: T) => void;
  inputMode?: "decimal";
  isInvalid?: boolean;
  placeholder: string;
}) {
  const [held, setHeld] = useState(() => ({ value, text: format(value) }));

  if (!Object.is(held.value, value)) setHeld({ value, text: format(value) });

  return (
    <TextField
      className="min-w-0"
      isInvalid={isInvalid}
      name={name}
      value={held.text}
      variant="secondary"
      onChange={(text) => {
        const next = parse(text);

        setHeld({ value: next, text });
        onChange(next);
      }}
    >
      <Label>{label}</Label>
      <Input className="text-base" inputMode={inputMode} placeholder={placeholder} />
    </TextField>
  );
}

/** An entry's amount, unit and Expiry Date, each optional. */
export function StockFields({
  amount,
  unit,
  expiryDate,
  onChange,
}: PantryStock & { onChange: (stock: Partial<PantryStock>) => void }) {
  const t = useTranslations("groceries.pantry");
  const locale = useLocale();
  const { formatUnitOnly } = useUnitFormatter();
  const decimal = new Intl.NumberFormat(locale, {
    numberingSystem: "latn",
    useGrouping: false,
    maximumFractionDigits: 3,
  });

  return (
    <div className="grid grid-cols-2 gap-3">
      <ParsedField
        format={(value) => (value === null || Number.isNaN(value) ? "" : decimal.format(value))}
        inputMode="decimal"
        isInvalid={!isHoldablePantryAmount(amount)}
        label={t("amount")}
        name="pantry-amount"
        parse={(text) => (text.trim() ? typedNumber(text) : null)}
        placeholder={t("optional")}
        value={amount}
        onChange={(value) => onChange({ amount: value })}
      />
      <ParsedField
        format={(value) => (value ? formatUnitOnly(value) : "")}
        label={t("unit")}
        name="pantry-unit"
        parse={(text) => text.trim() || null}
        placeholder={t("optional")}
        value={unit}
        onChange={(value) => onChange({ unit: value })}
      />
      <div className="col-span-2">
        <PanelDateField
          label={t("expiryDate")}
          name="pantry-expiry"
          value={expiryDate ? parseDate(expiryDate) : null}
          onChange={(value) => onChange({ expiryDate: value?.toString() ?? null })}
        />
      </div>
    </div>
  );
}
