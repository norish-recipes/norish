import type { ComponentProps } from "react";
import React from "react";
import { View } from "react-native";
import { IconButton } from "@/components/icon-button";
import { SheetInput } from "@/components/sheet-input";

/** A field with its add button beside it, a 48 pt circle in the field's fill; Return adds too.
 * `canAdd` is false while the field is empty or the write cannot happen. */
export function AddField({
  addLabel,
  addTestID,
  canAdd,
  onAdd,
  ...field
}: ComponentProps<typeof SheetInput> & {
  addLabel: string;
  addTestID: string;
  canAdd: boolean;
  onAdd: () => void;
}) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="min-w-0 flex-1">
        <SheetInput
          returnKeyType="done"
          // The keyboard stays up for the next one.
          submitBehavior="submit"
          {...field}
          onSubmitEditing={() => {
            if (canAdd) onAdd();
          }}
        />
      </View>
      <IconButton
        disabled={!canAdd}
        field
        icon="add"
        label={addLabel}
        testID={addTestID}
        onPress={onAdd}
      />
    </View>
  );
}
