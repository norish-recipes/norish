import type { PageAction } from "@/lib/page-action";
import type { ReactNode } from "react";
import React from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FadeEdge } from "@/components/fade-edge";
import { GlassPill } from "@/components/glass";
import { Ionicons } from "@/components/icon";
import { ModalHeader } from "@/components/modal-header";
import { OfflineCapsule } from "@/components/offline-capsule";
import { PageActionBarItem } from "@/components/side-bar-items";
import { useSettingsBack } from "@/hooks/use-settings-back";
import { useTokenColor } from "@/hooks/use-token-color";
import { HEADER_TITLE_STYLE } from "@/lib/header-title";
import { useText } from "@/lib/i18n/use-text";
import { useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";

/** A settings page: the native back header with its small centred title, and the scrolling groups.
 * Offline, a glass capsule says why the page's changes are off. An `action` floats at the foot, as the
 * glass bar item beside a side bar. As the unfolded list's `pane`, there is no native header. */
export function SettingsPage({
  title,
  testID,
  action,
  pane = false,
  children,
}: {
  title: string;
  testID: string;
  action?: PageAction;
  pane?: boolean;
  children?: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const [background, foreground] = useThemeColor(["background", "foreground"] as const);
  const { endBleed, barItems, barHeight } = useWindowLayout();
  const back = useSettingsBack();
  const pill = action && !barItems;

  return (
    <>
      {pane ? null : <ModalHeader back title={title} onClose={back} />}
      {action ? <PageActionBarItem action={action} /> : null}
      <View className="bg-background flex-1">
        {pane ? (
          <View className="justify-center px-5" style={{ height: barHeight }}>
            <Text numberOfLines={1} style={{ ...HEADER_TITLE_STYLE, color: foreground }}>
              {title}
            </Text>
          </View>
        ) : null}
        <ScrollView
          className="flex-1"
          // Grows to the page, so an empty state can centre in what the groups leave.
          contentContainerClassName={`grow px-5 ${pill ? "pb-32" : "pb-16"}`}
          automaticallyAdjustKeyboardInsets
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={{ marginRight: pane ? 0 : -endBleed }}
          testID={testID}
        >
          {pane ? null : <OfflineCapsule />}
          {children}
        </ScrollView>
        {pill ? (
          <>
            <FadeEdge color={background} edge="bottom" height={bottom + 96} />
            <View className="absolute inset-x-5" style={{ bottom: bottom + 16 }}>
              <ActionPill action={action} />
            </View>
          </>
        ) : null}
      </View>
    </>
  );
}

function ActionPill({ action: { labelId, icon, testID, route } }: { action: PageAction }) {
  const text = useText();
  const router = useRouter();
  const accent = useTokenColor("accent-text");
  const label = text(labelId);

  return (
    <GlassPill
      accessibilityLabel={label}
      className="flex-row items-center justify-center gap-2.5"
      testID={testID}
      onPress={() => router.push(route)}
    >
      <Ionicons color={accent} name={icon} size={22} />
      <Text className="text-foreground text-base font-semibold">{label}</Text>
    </GlassPill>
  );
}
