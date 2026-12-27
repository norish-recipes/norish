import React, { useState } from "react";
import { View } from "react-native";
import { Button, Host, HStack, Popover, Text } from "@expo/ui/swift-ui";
import {
  accessibilityIdentifier,
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  disabled,
  labelStyle,
  padding,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

/** A row's servings as a chip, which opens a native − n + popover. */
export function ServingsPopover({
  servings,
  testID,
  onChange,
}: {
  servings: number;
  testID: string;
  onChange: (servings: number) => void;
}) {
  const intl = useIntl();
  const [isPresented, setIsPresented] = useState(false);
  const [foreground] = useThemeColor(["foreground"] as const);
  const label = intl.formatMessage({ id: "groceries.panel.servings" });
  const step = (by: number, id: string, symbol: "minus" | "plus", name: string) => (
    <Button
      label={name}
      modifiers={[
        labelStyle("iconOnly"),
        buttonStyle("bordered"),
        buttonBorderShape("circle"),
        tint(foreground),
        disabled(servings + by < 1),
        accessibilityIdentifier(`${testID}-${id}`),
      ]}
      systemImage={symbol}
      onPress={() => onChange(servings + by)}
    />
  );

  return (
    // Claims the touch, so the row underneath does not plan its recipe.
    <View onStartShouldSetResponder={() => true}>
      <Host matchContents>
        <Popover
          arrowEdge="top"
          attachmentAnchor="bottom"
          isPresented={isPresented}
          onIsPresentedChange={setIsPresented}
        >
          <Popover.Trigger>
            <Button
              label={String(servings)}
              modifiers={[
                buttonStyle("bordered"),
                buttonBorderShape("capsule"),
                tint(foreground),
                accessibilityLabel(`${label}: ${servings}`),
                accessibilityIdentifier(testID),
              ]}
              systemImage="person.fill"
              onPress={() => setIsPresented(true)}
            />
          </Popover.Trigger>
          <Popover.Content>
            <HStack modifiers={[padding({ horizontal: 16, vertical: 12 })]} spacing={14}>
              <Text>{label}</Text>
              {step(
                -1,
                "decrease",
                "minus",
                intl.formatMessage({ id: "recipes.detail.decreaseServings" })
              )}
              <Text>{String(servings)}</Text>
              {step(
                1,
                "increase",
                "plus",
                intl.formatMessage({ id: "recipes.detail.increaseServings" })
              )}
            </HStack>
          </Popover.Content>
        </Popover>
      </Host>
    </View>
  );
}
