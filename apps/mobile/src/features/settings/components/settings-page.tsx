import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FadeEdge } from "@/components/fade-edge";
import { GlassPill } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { ModalHeader } from "@/components/modal-header";
import { OfflineCapsule } from "@/components/offline-capsule";
import { useTokenColor } from "@/hooks/use-token-color";
import { useThemeColor } from "heroui-native";

/** A page's one add action, floating on glass at its foot like the tabs' Add recipe. */
type PageAction = {
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  testID: string;
  onPress: () => void;
};

/** A settings page: the native back header with its small centred title, and the scrolling groups.
 * Offline, a glass capsule says why the page's changes are off. An `action` floats at the foot. */
export function SettingsPage({
  title,
  testID,
  action,
  children,
}: {
  title: string;
  testID: string;
  action?: PageAction;
  children?: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const [background] = useThemeColor(["background"] as const);
  const accent = useTokenColor("accent-text");

  return (
    <>
      <ModalHeader back title={title} />
      <View className="bg-background flex-1">
        <ScrollView
          className="flex-1"
          // Grows to the page, so an empty state can centre in what the groups leave.
          contentContainerClassName={`grow px-5 ${action ? "pb-32" : "pb-16"}`}
          automaticallyAdjustKeyboardInsets
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          testID={testID}
        >
          <OfflineCapsule />
          {children}
        </ScrollView>
        {action ? (
          <>
            <FadeEdge color={background} edge="bottom" height={bottom + 96} />
            <View className="absolute inset-x-5" style={{ bottom: bottom + 16 }}>
              <GlassPill
                accessibilityLabel={action.label}
                className="flex-row items-center justify-center gap-2.5"
                testID={action.testID}
                onPress={action.onPress}
              >
                <Ionicons color={accent} name={action.icon} size={22} />
                <Text className="text-foreground text-base font-semibold">{action.label}</Text>
              </GlassPill>
            </View>
          </>
        ) : null}
      </View>
    </>
  );
}
