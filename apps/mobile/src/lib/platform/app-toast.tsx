import type { ToastComponentProps } from "heroui-native";
import type { ComponentProps } from "react";
import React, { useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { useTokenColor } from "@/hooks/use-token-color";
import { spokenLabel } from "@/lib/spoken-label";
import { Button, Toast, useThemeColor } from "heroui-native";

export type ToastSeverity = "default" | "success" | "warning" | "danger";

const BADGE: Record<
  ToastSeverity,
  { icon: ComponentProps<typeof Ionicons>["name"]; circle: string; color: string }
> = {
  default: { icon: "information", circle: "bg-accent-soft", color: "accent-text" },
  success: { icon: "checkmark", circle: "bg-accent", color: "accent-foreground" },
  warning: {
    icon: "alert-circle-outline",
    circle: "bg-warning-soft",
    color: "warning-ink",
  },
  danger: { icon: "alert-circle-outline", circle: "bg-danger-soft", color: "danger" },
};

/** Every toast of the app: a pill with the severity's circle, title, optional body and action. */
export function AppToast({
  severity,
  title,
  body,
  actionLabel,
  onAction,
  ...props
}: ToastComponentProps & {
  severity: ToastSeverity;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const badge = BADGE[severity];
  const iconColor = useTokenColor(badge.color);
  const [foreground] = useThemeColor(["foreground"] as const);
  const pressedRef = useRef(false);

  return (
    <Toast
      {...props}
      // ponytail: opaque overlay, as heroui's glass theme forces; native glass drew nothing in the toast window.
      background={null}
      className="bg-overlay min-h-16 flex-row items-center gap-3 rounded-[32px] py-2.5 pr-2.5 pl-5"
      testID="toast"
    >
      {/* A tap dismisses, beside heroui's swipe up. */}
      <Pressable
        accessibilityLabel={spokenLabel(title, body)}
        accessibilityRole="alert"
        className="min-w-0 flex-1 flex-row items-center gap-3"
        testID="toast-dismiss"
        onPress={() => props.hide(props.id)}
      >
        <View className={`size-6 items-center justify-center rounded-full ${badge.circle}`}>
          <Ionicons color={iconColor ?? foreground} name={badge.icon} size={14} />
        </View>
        <View className="min-w-0 flex-1 gap-px">
          <Text className="text-foreground text-[15px] font-semibold">{title}</Text>
          {body ? <Text className="text-muted text-sm leading-[19px]">{body}</Text> : null}
        </View>
      </Pressable>
      {actionLabel ? (
        <Button
          accessibilityLabel={actionLabel}
          className="bg-accent-soft h-10 rounded-full px-[18px]"
          testID="toast-action"
          variant="ghost"
          onPress={() => {
            if (pressedRef.current) return;
            pressedRef.current = true;
            props.hide(props.id);
            onAction?.();
          }}
        >
          <Button.Label className="text-accent-text text-[15px] font-semibold">
            {actionLabel}
          </Button.Label>
        </Button>
      ) : null}
    </Toast>
  );
}
