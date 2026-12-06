import type { HeaderItem } from "@/lib/header-item";
import React, { useEffect, useRef } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { closeSheet } from "@/lib/after-sheet";
import { HEADER_SUBTITLE_SIZE, HEADER_TITLE_STYLE, headerTitleWidth } from "@/lib/header-title";
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

type SfSymbol = Extract<
  NonNullable<Extract<HeaderItem, { type: "button" }>["icon"]>,
  { type: "sfSymbol" }
>["name"];

/** The header's confirm item: a sheet's Save, an editor's Create. Without `onPress` it is disabled. */
export type HeaderConfirm = {
  label: string;
  /** A promise holds the item until it settles, so a second tap cannot start the action twice. */
  onPress?: () => void | Promise<unknown>;
  disabled?: boolean;
  /** A plain item in the danger colour, such as Disable, in place of the accent one. */
  destructive?: boolean;
};

/** What a sheet hands `Sheet`: its title, its one confirm and its other header actions. */
export type SheetActions = {
  confirm?: HeaderConfirm;
  secondary?: HeaderAction[];
};

/** A secondary action in the header: a glass item, or a menu entry where there are several. */
export type HeaderAction = {
  label: string;
  symbol: SfSymbol;
  onPress: () => void | Promise<unknown>;
  disabled?: boolean;
  /** In the danger colour, as a button or a menu entry. */
  destructive?: boolean;
};

/** The red bin: Delete on a grocery, Remove on a planned item or a repeat. */
export const destructiveAction = (
  label: string,
  onPress: HeaderAction["onPress"]
): HeaderAction => ({ label, symbol: "trash", destructive: true, onPress });

/** A sheet's or modal's native header: the title (with an optional subtitle), a glass Close (Back with `back`) on the left, and
 * on the right the secondary actions (one a glass item, several one menu) then the confirm. */
export function ModalHeader({
  title,
  subtitle,
  back = false,
  closable = true,
  onClose,
  confirm,
  secondary = [],
}: {
  title: string;
  /** A second, muted line under the title; the title becomes a two-line view. */
  subtitle?: string;
  /** The left item goes back to the sheet's form instead of closing the sheet. */
  back?: boolean;
  /** False disables the left item. */
  closable?: boolean;
  /** Going back by default. */
  onClose?: () => void;
  confirm?: HeaderConfirm;
  secondary?: HeaderAction[];
}) {
  const intl = useIntl();
  const { width: screenWidth } = useWindowDimensions();
  const [danger, accent, foreground, muted] = useThemeColor([
    "danger",
    "accent",
    "foreground",
    "muted",
  ] as const);
  // The native item is replaced a moment after a render: it calls this, so a press in that gap still runs the latest handler.
  const latestRef = useRef({ confirm, secondary });
  const busyRef = useRef(false);

  useEffect(() => {
    latestRef.current = { confirm, secondary };
  });

  // A press while the last one's action is still pending or the item is disabled does nothing.
  const run = (action?: { onPress?: HeaderAction["onPress"]; disabled?: boolean }) => {
    if (busyRef.current || action?.disabled) return;
    const result = action?.onPress?.();

    if (result instanceof Promise) {
      busyRef.current = true;
      const release = () => {
        busyRef.current = false;
      };

      result.then(release, release);
    }
  };

  const secondaryItems = (): HeaderItem[] => {
    const icon = ({ symbol }: HeaderAction) => ({ type: "sfSymbol", name: symbol }) as const;
    const press = (index: number) => () => run(latestRef.current.secondary[index]);

    if (secondary.length > 1) {
      const label = intl.formatMessage({ id: "recipes.actions.actionsLabel" });

      return [
        {
          type: "menu",
          label,
          accessibilityLabel: label,
          icon: { type: "sfSymbol", name: "ellipsis" },
          // One-off actions: a single-selection menu (the default) would check the last one tapped.
          menu: {
            multiselectable: true,
            items: secondary.map((action, index) => ({
              type: "action",
              label: action.label,
              icon: icon(action),
              destructive: action.destructive,
              disabled: action.disabled,
              onPress: press(index),
            })),
          },
        },
      ];
    }

    return secondary.map((action, index) => ({
      type: "button",
      label: action.label,
      accessibilityLabel: action.label,
      icon: icon(action),
      tintColor: action.destructive ? danger : undefined,
      disabled: action.disabled,
      onPress: press(index),
    }));
  };

  const confirmOff = !confirm?.onPress || !!confirm.disabled;
  // Several secondary actions fold into one ⋯ item.
  const titleWidth = headerTitleWidth(screenWidth, Math.min(secondary.length, 1), confirm?.label);

  const leftLabel = intl.formatMessage({
    id: back ? "common.actions.back" : "common.actions.close",
  });

  return (
    <Stack.Screen
      options={{
        title,
        headerTitle: subtitle
          ? () => (
              <View className="items-center" style={{ width: titleWidth }}>
                <Text numberOfLines={1} style={{ ...HEADER_TITLE_STYLE, color: foreground }}>
                  {title}
                </Text>
                <Text numberOfLines={1} style={{ color: muted, fontSize: HEADER_SUBTITLE_SIZE }}>
                  {subtitle}
                </Text>
              </View>
            )
          : undefined,
        headerBackVisible: false,
        unstable_headerLeftItems: () => [
          {
            type: "button",
            label: leftLabel,
            accessibilityLabel: leftLabel,
            icon: { type: "sfSymbol", name: back ? "chevron.backward" : "xmark" },
            disabled: !closable,
            onPress: onClose ?? closeSheet,
          },
        ],
        unstable_headerRightItems: () => [
          ...secondaryItems(),
          ...(confirm
            ? ([
                {
                  type: "button",
                  label: confirm.label,
                  accessibilityLabel: confirm.label,
                  variant: confirm.destructive ? "plain" : "prominent",
                  tintColor: confirmOff ? undefined : confirm.destructive ? danger : accent,
                  disabled: confirmOff,
                  // The native item type requires a handler; `disabled` above keeps it from firing.
                  onPress: () => run(latestRef.current.confirm),
                },
              ] as const)
            : []),
        ],
      }}
    />
  );
}
