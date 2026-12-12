import type { PageAction } from "@/lib/page-action";
import type { ReactNode } from "react";
import type { ViewStyle } from "react-native";
import React from "react";
import { ScrollView, Text, View } from "react-native";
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
import { useWindowInsets, useWindowLayout } from "@/lib/window-layout";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";

/** A settings page: the native back header with its small centred title, and the scrolling groups.
 * Offline, a capsule says why changes are off; an `action` floats at the foot, or is the bar's glass item. */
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
  const { bottom } = useWindowInsets();
  const [background] = useThemeColor(["background"] as const);
  const { barSide, endBleed, listPane, barItems, glassActionEnd } = useWindowLayout();
  const back = useSettingsBack();
  const pill = action && !barItems;
  const glassEnd = action && barItems ? glassActionEnd : null;

  return (
    <>
      <ModalHeader back title={title} onClose={back} />
      {action ? <PageActionBarItem action={action} /> : null}
      <View className="bg-background flex-1">
        <SettingsScroll
          place={listPane.pageBesideBar ? barSide.margin(-endBleed) : undefined}
          clearPill={!!pill}
          endPadding={glassEnd ?? undefined}
          testID={testID}
        >
          <OfflineCapsule />
          {children}
        </SettingsScroll>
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

/** The unfolded list's left pane: its title drawn where iOS puts the native one, over the groups. */
export function SettingsPane({
  title,
  testID,
  children,
}: {
  title: string;
  testID: string;
  children?: ReactNode;
}) {
  const [foreground] = useThemeColor(["foreground"] as const);
  const { barHeight, barTitleCentre, pageStart } = useWindowLayout();

  return (
    <View className="bg-background flex-1" style={{ paddingLeft: pageStart }}>
      {/* Centred where the native bar beside it centres its title, the box still ending with the bar. */}
      <View
        className="justify-center px-5"
        style={{ height: barHeight, paddingTop: 2 * barTitleCentre - barHeight }}
      >
        <Text numberOfLines={1} style={{ ...HEADER_TITLE_STYLE, color: foreground }}>
          {title}
        </Text>
      </View>
      <SettingsScroll testID={testID}>{children}</SettingsScroll>
    </View>
  );
}

/** The groups' scroll, its `place` running it on to the side bar, clearing a floating pill,
 * or ending `endPadding` under its last row. */
function SettingsScroll({
  testID,
  place,
  clearPill = false,
  endPadding,
  children,
}: {
  testID: string;
  place?: ViewStyle;
  clearPill?: boolean;
  endPadding?: number;
  children: ReactNode;
}) {
  return (
    <ScrollView
      className="flex-1"
      // Grows to the page, so an empty state can centre in what the groups leave.
      contentContainerClassName={`grow px-5 ${clearPill ? "pb-32" : "pb-16"}`}
      contentContainerStyle={endPadding === undefined ? undefined : { paddingBottom: endPadding }}
      automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={place}
      testID={testID}
    >
      {children}
    </ScrollView>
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
