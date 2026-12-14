"use client";

import { PanelDateField } from "@/components/shared/panel-date-field";
import { useUnitFormatter } from "@/hooks/use-unit-formatter";
import { Input, Label, TextField } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { useLocale, useTranslations } from "next-intl";

import type { PantryStock } from "@norish/shared/lib/pantry";
import { useStockText } from "@norish/shared-react/groceries";

function StockField({
  label,
  name,
  text,
  onChange,
  inputMode,
  isInvalid,
  placeholder,
}: {
  label: string;
  name: string;
  text: string;
  onChange: (text: string) => void;
  inputMode?: "decimal";
  isInvalid?: boolean;
  placeholder: string;
}) {
  return (
    <TextField
      className="min-w-0"
      isInvalid={isInvalid}
      name={name}
      value={text}
      variant="secondary"
      onChange={onChange}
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
  const { amountText, setAmountText, amountInvalid, unitText, setUnitText } = useStockText(
    { amount, unit, expiryDate },
    onChange,
    locale,
    formatUnitOnly
  );

  return (
    <div className="grid grid-cols-2 gap-3">
      <StockField
        inputMode="decimal"
        isInvalid={amountInvalid}
        label={t("amount")}
        name="pantry-amount"
        placeholder={t("optional")}
        text={amountText}
        onChange={setAmountText}
      />
      <StockField
        label={t("unit")}
        name="pantry-unit"
        placeholder={t("optional")}
        text={unitText}
        onChange={setUnitText}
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
