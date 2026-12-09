import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useIntl } from "react-intl";

/** Text clamped to `lines` with Show more and Show less; text that already fits is drawn plain. */
export function ClampedText({
  text,
  lines,
  className,
  centred = false,
}: {
  text: string;
  lines: number;
  className: string;
  centred?: boolean;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);

  return (
    <View className={`gap-1 ${centred ? "items-center" : "items-start"}`}>
      <Text
        className={className}
        numberOfLines={open ? undefined : lines}
        onTextLayout={(event) => {
          if (!open) setClamped(event.nativeEvent.lines.length > lines);
        }}
      >
        {text}
      </Text>
      {clamped || open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={8}
          onPress={() => setOpen(!open)}
        >
          <Text className="text-muted text-xs font-medium">
            {intl.formatMessage({
              id: open ? "recipes.detail.showLess" : "recipes.detail.showMore",
            })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
