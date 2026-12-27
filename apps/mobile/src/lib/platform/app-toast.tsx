import type { ToastComponentProps } from "heroui-native";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, View } from "react-native";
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
function usePlace() {
  const homeIndicator = useWindowInsets().bottom;
  const { glassActionRest, unfolded, sideBar } = useWindowLayout();
  const barHidden = useTabBarHidden();
  const minimised = useTabBarMinimised();
  const [keyboard, setKeyboard] = useState(() => Keyboard.metrics()?.height ?? 0);

  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", (event) => setKeyboard(event.endCoordinates.height)),
      Keyboard.addListener("keyboardWillHide", () => setKeyboard(0)),
    ];

    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  const floor = homeIndicator + CONTAINER_GAP;
  const rest = barHidden
    ? floor
    : (glassActionRest ?? accessoryTop(homeIndicator, minimised) + TAB_BAR_ACCESSORY_GAP);
  const bottom = Math.max(rest, keyboard + TAB_BAR_ACCESSORY_GAP) - floor;

  // Unfolded, it ends at the side bar, over the content column beside it.
  return unfolded && sideBar > 0
    ? { bottom, left: "auto" as const, width: UNFOLDED_WIDTH }
    : { bottom };
}

/** Every toast of the app: a pill with the title, an optional second line and at most one action. */
export function AppToast({
  title,
  body,
  actionLabel,
  onAction,
  ...props
}: ToastComponentProps & {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const place = usePlace();
  const pressedRef = useRef(false);

  return (
    <Toast
      {...props}
      // ponytail: opaque overlay, as heroui's glass theme forces; native glass drew nothing in the toast window.
      background={null}
      className="bg-overlay min-h-[52px] flex-row items-center gap-3 rounded-[26px] py-2 pr-2 pl-5"
      placement="bottom"
      style={place}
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
          accessibilityLabel={actionLabel}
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
          <Button.Label className="text-foreground text-[15px] font-semibold">
            {actionLabel}
          </Button.Label>
        </Button>
      ) : null}
    </Toast>
  );
}
