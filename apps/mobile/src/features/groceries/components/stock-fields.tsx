import React from "react";
import { TextInput, View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { SliceHairline } from "@/components/slice-row";
import { Switch } from "@/components/switch";
import { useAccentTextColor } from "@/hooks/use-accent-text-color";
import { useTokenColor } from "@/hooks/use-token-color";
import { DatePicker, Host } from "@expo/ui/swift-ui";
import {
  accessibilityIdentifier,
  accessibilityLabel,
  datePickerStyle,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { useIntl } from "react-intl";

import type { PantryStock } from "@norish/shared/lib/pantry";
import { useStockText } from "@norish/shared-react/groceries";
import { useToday } from "@norish/shared-react/reader";
import { useUnitFormatter } from "@norish/shared-react/recipes";
import { dateKey, parseDateKey } from "@norish/shared/lib/helpers";

/** A value typed at the end of its row. No line height: iOS drops typed text below centre with one. */
function RowInput({
  label,
  testID,
  value,
  invalid = false,
  decimal = false,
  onChange,
}: {
  label: string;
  testID: string;
  value: string;
  invalid?: boolean;
  decimal?: boolean;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const muted = useTokenColor("muted");

  return (
    <TextInput
      accessibilityLabel={label}
      autoCapitalize="none"
      className={`min-h-11 flex-1 text-right text-[16px] ${invalid ? "text-danger" : "text-foreground"}`}
      keyboardType={decimal ? "decimal-pad" : "default"}
      placeholder={intl.formatMessage({ id: "groceries.pantry.optional" })}
      placeholderTextColor={muted}
      testID={testID}
      value={value}
      onChangeText={onChange}
    />
  );
}

/** An entry's amount, unit and Expiry Date, each optional. The date is a chip that opens the
 * system calendar, or with `calendar` the calendar itself. */
export function StockFields({
  stock,
  calendar = false,
  onChange,
}: {
  stock: PantryStock;
  calendar?: boolean;
  onChange: (stock: Partial<PantryStock>) => void;
}) {
  const intl = useIntl();
  const today = useToday();
  const accentText = useAccentTextColor();
  const { formatUnitOnly } = useUnitFormatter(intl.locale);
  const { amountText, setAmountText, amountInvalid, unitText, setUnitText } = useStockText(
    stock,
    onChange,
    intl.locale,
    formatUnitOnly
  );
  const { expiryDate } = stock;
  const label = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const picker = expiryDate ? (
    <Host matchContents={calendar ? { vertical: true } : true} ignoreSafeArea="all">
      <DatePicker
        modifiers={[
          accessibilityIdentifier("pantry-expiry-date"),
          accessibilityLabel(label("expiryDate")),
          datePickerStyle(calendar ? "graphical" : "compact"),
          ...(accentText ? [tint(accentText)] : []),
        ]}
        selection={parseDateKey(expiryDate)}
        onDateChange={(next) => onChange({ expiryDate: dateKey(next) })}
      />
    </Host>
  ) : null;

  return (
    <Card>
      <CardRow first label={label("amount")}>
        <RowInput
          decimal
          invalid={amountInvalid}
          label={label("amount")}
          testID="pantry-amount"
          value={amountText}
          onChange={setAmountText}
        />
      </CardRow>
      <CardRow label={label("unit")}>
        <RowInput
          label={label("unit")}
          testID="pantry-unit"
          value={unitText}
          onChange={setUnitText}
        />
      </CardRow>
      <CardRow
        hint={
          calendar && expiryDate
            ? intl.formatDate(parseDateKey(expiryDate), {
                weekday: "long",
                day: "numeric",
                month: "long",
              })
            : undefined
        }
        label={label("expiryDate")}
      >
        {calendar ? null : picker}
        <Switch
          accessibilityLabel={label("expiryDate")}
          isSelected={expiryDate !== null}
          testID="pantry-expiry-switch"
          onSelectedChange={(on) => onChange({ expiryDate: on ? today : null })}
        />
      </CardRow>
      {calendar && picker ? (
        <View className="px-2 pb-2">
          <SliceHairline first={false} />
          {picker}
        </View>
      ) : null}
    </Card>
  );
}
