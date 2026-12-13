import type { ReactNode } from "react";
import React, { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import type { LabelledField } from "@norish/shared-react/recipes";
import { filledFields } from "@norish/shared-react/recipes";

import { rowHairline } from "../utils/row-hairline";

/** The narrowest a card may be, in points at the default text size, to hold two fields abreast. */
const ABREAST_WIDTH = 240;

/** A card of rows under hairlines, without a title; a false row is left out. */
export function FieldsCard({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <View className="bg-surface rounded-3xl px-4.5 py-1" testID={testID}>
      {React.Children.toArray(children).map((row, index, rows) => (
        <View key={index} className={rowHairline(rows, index)}>
          {row}
        </View>
      ))}
    </View>
  );
}

/** Short values side by side, stacked in a narrow card or at large text; a lone one takes the row. */
function Fields({ fields }: { fields: LabelledField<string>[] }) {
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const stacked = width > 0 && width < ABREAST_WIDTH * fontScale;

  return (
    <View
      className={stacked ? undefined : "flex-row"}
      // A hidden tab reports no width; the last one stands.
      onLayout={({ nativeEvent: { layout } }) => layout.width && setWidth(layout.width)}
    >
      {fields.map(({ label, value }, index) => (
        <View
          key={label}
          accessible
          className={`py-3 ${stacked ? "" : "min-w-0 flex-1"} ${
            index === 0
              ? stacked || fields.length === 1
                ? ""
                : "pe-4"
              : stacked
                ? "border-separator border-t"
                : "border-separator border-s ps-4"
          }`}
        >
          <Text className="text-muted text-sm">{label}</Text>
          <Text className="text-foreground text-base font-semibold">{value}</Text>
        </View>
      ))}
    </View>
  );
}

/** A `FieldsCard` row of the fields with a value, or false with none. */
export function fieldsRow(fields: LabelledField<string | null>[]) {
  const shown = filledFields(fields);

  return shown.length > 0 && <Fields fields={shown} />;
}
