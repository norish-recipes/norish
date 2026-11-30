import React from "react";
import { ScrollView, Text, View } from "react-native";
import { GlassSurface } from "@/components/glass";
import { PressableScale } from "@/components/pressable-scale";
import { useText } from "@/lib/i18n/use-text";

import type { Completion } from "@norish/shared/lib/completions";

/** The names as glass chips in the sheet's bottom row, on the keyboard's top edge, drawn as Search's
 * scope row. It holds its height while the field is focused, empty or not, so the sheet stays put. */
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
    <View className="min-h-12 justify-center" testID="grocery-completions">
      <ScrollView
        horizontal
        contentContainerClassName="gap-2 px-4 py-1.5"
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
      >
        {completions.map((completion) => (
          <PressableScale
            key={completion.fill}
            accessibilityLabel={text("common.completions.fill", { text: completion.fill })}
            accessibilityRole="button"
            className="h-9 flex-none flex-row items-center rounded-full px-3.5"
            // 36 pt like the scope chips, 44 pt to the finger.
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onFill(completion.fill)}
          >
            <GlassSurface radius={18} />
            <Text className="text-foreground text-[15px] font-medium" numberOfLines={1}>
              {completion.text}
            </Text>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}
