import type { ToastComponentProps } from "heroui-native";
import type { ReactNode } from "react";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useKeyboardHeight } from "@/hooks/use-keyboard-height";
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

/** How long a toast with an action stays in view: long enough to reach its button. */
export const ACTION_MS = 8000;

function useScreenReader() {
  const [isOn, setIsOn] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setIsOn);
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setIsOn);

    return () => subscription.remove();
  }, []);

  return isOn;
}

/** Hides a toast whose action is only there once its time is up, which doesn't run while a newer toast
 * covers it; with a screen reader on, it stays until it is used or dismissed. */
function useActionTime(
  onlyHere: boolean,
  { id, index, total, hide }: Pick<ToastComponentProps, "id" | "index" | "total" | "hide">
) {
  const leftRef = useRef(ACTION_MS);
  const [isCovered, setIsCovered] = useState(false);
  const isPaused = useScreenReader() || isCovered;

  useAnimatedReaction(
    () => index < total.get() - 1,
    (now, was) => {
      if (now !== was) scheduleOnRN(setIsCovered, now);
    }
  );
  useEffect(() => {
    if (!onlyHere || isPaused) return;
    const since = Date.now();
    const timer = setTimeout(() => hide(id), leftRef.current);

    return () => {
      clearTimeout(timer);
      leftRef.current -= Date.now() - since;
    };
  }, [onlyHere, isPaused, hide, id]);
}

/** The pill's own row where a popover stacks over it; else the toast is the row. */
function Row({ className, children }: { className?: string; children: ReactNode }) {
  return className ? <View className={className}>{children}</View> : <>{children}</>;
}

/** Every toast of the app: a pill with the title, an optional second line and at most one action. One
 * whose action is only there times itself: show it as "persistent". */
export function AppToast({
  title,
  body,
  actionLabel,
  accessory,
  above,
  onAction,
  onlyHere = false,
  ...props
}: ToastComponentProps & {
  title: string;
  body?: string;
  actionLabel?: string;
  /** A control of its own at the pill's end, which leaves the toast up. */
  accessory?: ReactNode;
  /** A popover over the pill, inside the toast's frame: iOS takes no touches outside it. When
   * given, even as null, the pill is drawn as the frame's child, so opening it keeps the pill. */
  above?: ReactNode;
  onAction?: () => void;
  /** The action can't be reached another way, as Undo and Retry. */
  onlyHere?: boolean;
}) {
  const pressedRef = useRef(false);
  const pill = "bg-overlay min-h-[52px] flex-row items-center gap-3 rounded-[26px] py-2 pr-2 pl-5";
  const stacks = above !== undefined;
  const dismiss = () => props.hide(props.id);

  useActionTime(onlyHere, props);

  return (
    <Toast
      {...props}
      // ponytail: opaque overlay, as heroui's glass theme forces; native glass drew nothing in the toast window.
      background={null}
      className={stacks ? "items-end gap-2 border-0 bg-transparent p-0 shadow-none" : pill}
      placement="bottom"
      testID="toast"
      onAccessibilityEscape={dismiss}
    >
      {above}
      <Row className={stacks ? `${pill} self-stretch` : undefined}>
        {/* A tap dismisses, beside heroui's swipe; not next to an action, where it is a near miss. */}
        <Pressable
          accessibilityLabel={spokenLabel(title, body)}
          accessibilityRole="alert"
          className="min-w-0 flex-1"
          testID="toast-dismiss"
          onPress={actionLabel ? undefined : dismiss}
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
              dismiss();
              onAction?.();
            }}
          >
            <Button.Label className="text-foreground text-[15px] font-semibold">
              {actionLabel}
            </Button.Label>
          </Button>
        ) : null}
        {accessory}
      </Row>
    </Toast>
  );
}
