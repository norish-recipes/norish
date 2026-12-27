import type { ToastComponentProps } from "heroui-native";
import type { ReactNode } from "react";
import React, { useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useKeyboardHeight } from "@/hooks/use-keyboard-height";
import { useTokenColor } from "@/hooks/use-token-color";
import { spokenLabel } from "@/lib/spoken-label";
import { useTabBarMinimised } from "@/lib/tab-accessory-placement";
import { accessoryTop, TAB_BAR_ACCESSORY_GAP } from "@/lib/tab-bar-placement";
import { useTabBarHidden } from "@/lib/tab-bar-visibility";
import { useWindowInsets, useWindowLayout } from "@/lib/window-layout";
import { Button, Toast } from "heroui-native";

/** What heroui's toast container already keeps under a toast, over the home indicator. */
const CONTAINER_GAP = 6;
/** The pill's width where an unfolded Duo would otherwise stretch it across both columns. */
const UNFOLDED_WIDTH = 360;

/** Where the pill sits: above the tab bar and the page's action, low over a sheet or a screen with
 * its own chrome, and always above the keyboard. */
function useToastPlacement() {
  const homeIndicator = useWindowInsets().bottom;
  const { glassActionRest, unfolded, sideBar, barRoom } = useWindowLayout();
  const barHidden = useTabBarHidden();
  const minimised = useTabBarMinimised();
  const keyboard = useKeyboardHeight();

  const floor = homeIndicator + CONTAINER_GAP;
  const rest = barHidden
    ? floor
    : (glassActionRest ?? accessoryTop(homeIndicator, minimised) + TAB_BAR_ACCESSORY_GAP);
  const bottom = Math.max(rest, keyboard + TAB_BAR_ACCESSORY_GAP) - floor;

  // heroui's container pads for the side bar left to right; mirrored, the margins move that room across.
  const beside = { marginBottom: bottom, marginLeft: barRoom.left, marginRight: -barRoom.left };
  if (!unfolded || sideBar === 0) return beside;
  // Unfolded, it ends at the side bar, over the content column beside it.
  const alignSelf = barRoom.left ? ("flex-start" as const) : ("flex-end" as const);

  return { ...beside, width: UNFOLDED_WIDTH, alignSelf };
}

/** Wraps heroui's toasts and moves them as one: iOS takes no touches outside a toast's own frame. */
export function ToastPlacement({ children }: { children: ReactNode }) {
  const placement = useToastPlacement();

  return (
    <View pointerEvents="box-none" style={{ flex: 1, ...placement }} testID="toast-placement">
      {children}
    </View>
  );
}

/** Every toast of the app: a pill with the title, an optional second line and at most one action. */
export function AppToast({
  title,
  body,
  actionLabel,
  actionIcon,
  actionSpoken,
  onAction,
  ...props
}: ToastComponentProps & {
  title: string;
  body?: string;
  actionLabel?: string;
  /** A glyph before the action's label, and what VoiceOver says instead of the two. */
  actionIcon?: "person";
  actionSpoken?: string;
  onAction?: () => void;
}) {
  const pressedRef = useRef(false);
  const foreground = useTokenColor("foreground");

  return (
    <Toast
      {...props}
      // ponytail: opaque overlay, as heroui's glass theme forces; native glass drew nothing in the toast window.
      background={null}
      className="bg-overlay min-h-[52px] flex-row items-center gap-3 rounded-[26px] py-2 pr-2 pl-5"
      placement="bottom"
      testID="toast"
    >
      {/* A tap dismisses, beside heroui's swipe. */}
      <Pressable
        accessibilityLabel={spokenLabel(title, body)}
        accessibilityRole="alert"
        className="min-w-0 flex-1"
        testID="toast-dismiss"
        onPress={() => props.hide(props.id)}
      >
        <View className="gap-px">
          <Text className="text-foreground text-[15px] font-medium">{title}</Text>
          {body ? <Text className="text-muted text-sm leading-[19px]">{body}</Text> : null}
        </View>
      </Pressable>
      {actionLabel ? (
        <Button
          accessibilityLabel={actionSpoken ?? actionLabel}
          className="bg-default h-9 rounded-full px-3.5"
          hitSlop={{ top: 4, bottom: 4 }}
          testID="toast-action"
          variant="ghost"
          onPress={() => {
            if (pressedRef.current) return;
            pressedRef.current = true;
            props.hide(props.id);
            onAction?.();
          }}
        >
          {actionIcon ? <Ionicons color={foreground} name={actionIcon} size={15} /> : null}
          <Button.Label className="text-foreground text-[15px] font-semibold">
            {actionLabel}
          </Button.Label>
        </Button>
      ) : null}
    </Toast>
  );
}
