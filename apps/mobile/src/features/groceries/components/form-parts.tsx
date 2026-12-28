import type { ComponentProps } from "react";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { SHEET_FIELD, SheetInput } from "@/components/sheet-input";
import { Input, TextField, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";

import { useRecurrenceLabel } from "../hooks/use-recurrence-label";

/** One line centred in exactly 48 pt; more lines grow the field, its corners kept. */
const LINES = "h-auto min-h-12 rounded-[24px] pt-3.5 pb-[13px]";

/** The grocery's text: an amount, a unit and a name, or "milk every week". */
export function NameField({
  value,
  placeholderId,
  testID,
  fieldRef,
  keepsFocus = false,
  completes = false,
  takesLines = false,
  onChange,
  onSubmit,
  onFocus,
  onBlur,
}: {
  value: string;
  placeholderId: string;
  testID: string;
  fieldRef?: ComponentProps<typeof Input>["ref"];
  /** Return submits with the keyboard left up, for the next one. */
  keepsFocus?: boolean;
  /** Our names take the keyboard's prediction row, so its own predictions go off. */
  completes?: boolean;
  /** A pasted list keeps its line breaks: a one-line iOS field turns them into spaces. */
  takesLines?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const intl = useIntl();
  const input = (
    <SheetInput
      ref={fieldRef}
      accessibilityLabel={intl.formatMessage({ id: "groceries.mobile.itemLabel" })}
      autoCorrect={!completes}
      className={takesLines ? `${LINES} absolute inset-0` : undefined}
      multiline={takesLines}
      placeholder={intl.formatMessage({ id: placeholderId })}
      returnKeyType="done"
      spellCheck={!completes}
      submitBehavior={keepsFocus ? "submit" : "blurAndSubmit"}
      testID={testID}
      value={value}
      onBlur={onBlur}
      onChangeText={onChange}
      onFocus={onFocus}
      onSubmitEditing={onSubmit}
    />
  );

  return (
    <TextField>
      {takesLines ? (
        <View>
          {/* Its text sets the height: iOS keeps a multiline field's own when code changes the value. */}
          <Text
            accessibilityElementsHidden
            className={`${SHEET_FIELD} ${LINES} px-4 font-normal opacity-0`}
          >
            {value}
          </Text>
          {input}
        </View>
      ) : (
        input
      )}
    </TextField>
  );
}

/** The repeat under the field: the one the text states, a dashed pill a tap takes, and the one
 * it has, a filled pill that opens Repeat and has an ×. */
export function RepeatPills({
  detected,
  confirmed,
  onConfirmDetected,
  onEdit,
  onRemove,
}: {
  detected: RecurrencePattern | null;
  confirmed: RecurrencePattern | null;
  onConfirmDetected: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const label = useRecurrenceLabel();
  const [muted] = useThemeColor(["muted"] as const);

  if (!detected && !confirmed) return null;

  return (
    <View className="flex-row flex-wrap items-center gap-2 px-1" testID="repeat-pills">
      {detected ? (
        <Pressable
          accessibilityRole="button"
          className="border-muted h-8 flex-row items-center gap-1.5 rounded-full border border-dashed px-3"
          testID="repeat-detected"
          onPress={onConfirmDetected}
        >
          <Ionicons color={muted} name="repeat" size={14} />
          <Text className="text-muted text-sm font-medium">{label(detected)}</Text>
        </Pressable>
      ) : null}
      {confirmed ? (
        <View className="flex-row items-center">
          <Pressable accessibilityRole="button" testID="repeat-confirmed" onPress={onEdit}>
            <Pill icon="repeat" size="tag">
              {label(confirmed)}
            </Pill>
          </Pressable>
          <Pressable
            accessibilityLabel={intl.formatMessage({ id: "groceries.mobile.removeRepeat" })}
            accessibilityRole="button"
            className="size-8 items-center justify-center"
            testID="repeat-remove"
            onPress={onRemove}
          >
            <Ionicons color={muted} name="close" size={14} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
