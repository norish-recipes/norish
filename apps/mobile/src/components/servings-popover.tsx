import type { ReactElement } from "react";
import React, { useState } from "react";
import { View } from "react-native";
import { useTokenColor } from "@/hooks/use-token-color";
import { Button, Host, HStack, Popover, Text } from "@expo/ui/swift-ui";
import {
  accessibilityIdentifier,
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled,
  labelStyle,
  padding,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { useIntl } from "react-intl";

/** A count as a chip, which opens a native − n + popover, from one to `max`. */
export function CountPopover({
  count,
  max = Infinity,
  label,
  decreaseLabel,
  increaseLabel,
  chip,
  isDisabled = false,
  testID,
  onChange,
  onClose,
}: {
  count: number;
  max?: number;
  /** What is counted, in the popover and before the count for a screen reader. */
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  /** The chip's own content, as tall as a sheet's controls; the count beside a person without it. */
  chip?: ReactElement;
  isDisabled?: boolean;
  testID: string;
  onChange: (count: number) => void;
  /** The popover closed. */
  onClose?: () => void;
}) {
  const [isPresented, setIsPresented] = useState(false);
  const foreground = useTokenColor("foreground");
  const step = (by: number, id: string, symbol: "minus" | "plus", name: string) => (
    <Button
      label={name}
      modifiers={[
        labelStyle("iconOnly"),
        buttonStyle("bordered"),
        buttonBorderShape("circle"),
        ...(foreground ? [tint(foreground)] : []),
        disabled(count + by < 1 || count + by > max),
        accessibilityIdentifier(`${testID}-${id}`),
      ]}
      systemImage={symbol}
      onPress={() => onChange(count + by)}
    />
  );
  const trigger = {
    modifiers: [
      buttonStyle("bordered"),
      buttonBorderShape("capsule"),
      ...(chip ? [controlSize("large")] : []),
      ...(foreground ? [tint(foreground)] : []),
      disabled(isDisabled),
      accessibilityLabel(`${label}: ${count}`),
      accessibilityIdentifier(testID),
    ],
    onPress: () => setIsPresented(true),
  };

  return (
    // Claims the touch, so the row underneath does not take it as its own.
    <View onStartShouldSetResponder={() => true}>
      <Host matchContents>
        <Popover
          arrowEdge="top"
          attachmentAnchor="bottom"
          isPresented={isPresented}
          onIsPresentedChange={(next) => {
            setIsPresented(next);
            if (!next) onClose?.();
          }}
        >
          <Popover.Trigger>
            {chip ? (
              <Button {...trigger}>{chip}</Button>
            ) : (
              <Button {...trigger} label={String(count)} systemImage="person.fill" />
            )}
          </Popover.Trigger>
          <Popover.Content>
            <HStack modifiers={[padding({ horizontal: 16, vertical: 12 })]} spacing={14}>
              <Text>{label}</Text>
              {step(-1, "decrease", "minus", decreaseLabel)}
              <Text>{String(count)}</Text>
              {step(1, "increase", "plus", increaseLabel)}
            </HStack>
          </Popover.Content>
        </Popover>
      </Host>
    </View>
  );
}

/** A row's servings as a chip, which opens a native − n + popover. */
export function ServingsPopover({
  servings,
  ...props
}: { servings: number } & Pick<
  React.ComponentProps<typeof CountPopover>,
  "isDisabled" | "testID" | "onChange" | "onClose"
>) {
  const intl = useIntl();

  return (
    <CountPopover
      {...props}
      count={servings}
      decreaseLabel={intl.formatMessage({ id: "recipes.detail.decreaseServings" })}
      increaseLabel={intl.formatMessage({ id: "recipes.detail.increaseServings" })}
      label={intl.formatMessage({ id: "groceries.panel.servings" })}
    />
  );
}
