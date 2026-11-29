import React from "react";
import { Pressable, Text, View } from "react-native";
import { useText } from "@/lib/i18n/use-text";

import type { Completion } from "@norish/shared/lib/completions";

/** Up to three names in the sheet's bottom row, on the keyboard's top edge: the row its own
 * predictions take. It holds its height while the field is focused, empty or not, so the sheet stays put. */
export function CompletionBar({
  focused,
  completions,
  onFill,
}: {
  focused: boolean;
  completions: readonly Completion[];
  onFill: (fill: string) => void;
}) {
  const text = useText();

  if (!focused) return null;

  return (
    <View className="min-h-11 flex-row items-center" testID="grocery-completions">
      {completions.map((completion, index) => (
        <React.Fragment key={completion.fill}>
          {index > 0 ? <View className="bg-separator h-6 w-px" /> : null}
          <Pressable
            accessibilityLabel={text("common.completions.fill", { text: completion.fill })}
            accessibilityRole="button"
            className="min-h-11 flex-1 items-center justify-center px-2"
            onPress={() => onFill(completion.fill)}
          >
            <Text className="text-foreground text-base" numberOfLines={1}>
              {completion.text}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );
}
