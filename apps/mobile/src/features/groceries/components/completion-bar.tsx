import React from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardExtender } from "react-native-keyboard-controller";
import { useText } from "@/lib/i18n/use-text";

import type { Completion } from "@norish/shared/lib/completions";

/** Up to three names on the keyboard itself, in the row its own predictions take. The row stays
 * while the field has the keyboard, empty or not, so the keyboard keeps its height. */
export function CompletionBar({
  completions,
  onFill,
}: {
  completions: readonly Completion[];
  onFill: (fill: string) => void;
}) {
  const text = useText();

  return (
    // The extender's own place in the sheet takes no room: its content lives on the keyboard.
    <View className="absolute">
      <KeyboardExtender>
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
      </KeyboardExtender>
    </View>
  );
}
