import type { ComponentProps } from "react";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { SHEET_FIELD, SheetInput } from "@/components/sheet-input";
import { cn, Input, TextField, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { RecurrencePattern } from "@norish/shared/contracts/recurrence";

import { useRecurrenceLabel } from "../hooks/use-recurrence-label";

/** The lines a pasted entry grows the field to before it scrolls. */
const MOST_LINES = 4;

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
  const placeholder = intl.formatMessage({ id: placeholderId });
  const input = (
    <SheetInput
      ref={fieldRef}
      accessibilityLabel={intl.formatMessage({ id: "groceries.mobile.itemLabel" })}
      autoCorrect={!completes}
      // The box around it is the field, so it scrolls by whole lines; a tap on the box's rim is its own.
      className={
        takesLines
          ? "absolute inset-0 h-auto min-h-0 rounded-none border-0 bg-transparent px-0 py-0"
          : undefined
      }
      hitSlop={takesLines ? { top: 14, bottom: 14, left: 16, right: 16 } : undefined}
      multiline={takesLines}
      placeholder={placeholder}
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
        <View
          className={cn(
            SHEET_FIELD,
            "h-auto min-h-12 justify-center rounded-[24px] px-4 py-[13px]"
          )}
        >
          <View>
            {/* Its text sets the height: iOS keeps a multiline field's own when code changes the value. */}
            <Text
              accessibilityElementsHidden
              className="text-[16px] font-normal opacity-0"
              numberOfLines={MOST_LINES}
            >
              {value || placeholder}
            </Text>
            {input}
          </View>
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
