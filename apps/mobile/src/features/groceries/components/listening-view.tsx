import type { ScrollViewInstance } from "react-native";
import React, { useRef } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { PillButton } from "@/components/pill-button";
import { SheetScrollView } from "@/components/sheet";
import { useTokenColor } from "@/hooks/use-token-color";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

import type { ToAddRow } from "@norish/shared-react/groceries";

import type { useListening } from "../hooks/use-listening";
import { useSpeechLevel } from "../hooks/use-listening";
import { ToAddList } from "./to-add-list";

/** Each bar's share of the level, so the bars rise as a wave rather than a block. */
const BAR_SHARES = [0.35, 0.6, 0.85, 0.5, 1, 0.7, 0.9, 0.55, 0.3];

/** The input level as bars while listening, a row of dots once stopped. */
function LevelBars({ listening }: { listening: boolean }) {
  const level = useSpeechLevel((state) => (listening ? state.level : -2));
  const loud = Math.min(Math.max((level + 2) / 12, 0), 1);

  return (
    <View
      accessibilityElementsHidden
      className="h-8 flex-row items-center gap-1.5"
      importantForAccessibility="no-hide-descendants"
    >
      {BAR_SHARES.map((share) => (
        <View
          key={share}
          className={`w-1 rounded-full ${listening ? "bg-accent" : "bg-muted"}`}
          style={{ height: listening ? 6 + 26 * loud * share : 4 }}
        />
      ))}
    </View>
  );
}

/** Speaking in the Add sheet: the words as heard, the "to add" list as they are read, and the big
 * button that stops and starts listening. */
export function ListeningView({
  listening,
  rows,
  onOpen,
  onRemove,
  onType,
}: {
  listening: ReturnType<typeof useListening>;
  rows: readonly ToAddRow[];
  onOpen: (row: ToAddRow) => void;
  onRemove: (row: ToAddRow) => void;
  onType: () => void;
}) {
  const intl = useIntl();
  const background = useTokenColor("background");
  const foreground = useTokenColor("foreground");
  const wordsRef = useRef<ScrollViewInstance>(null);
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const { phase, words, start, stop } = listening;
  const on = phase === "listening";
  const refused = phase === "refused";
  const said = words.said.join(" ");

  return (
    <View className="flex-1" testID="pantry-listening">
      <SheetScrollView nested contentClassName="gap-4">
        {said || words.now ? (
          // At most four lines, kept at the newest words.
          <ScrollView
            ref={wordsRef}
            className="max-h-40"
            showsVerticalScrollIndicator={false}
            testID="pantry-heard"
            onContentSizeChange={() => wordsRef.current?.scrollToEnd({ animated: true })}
          >
            <Text
              className="text-foreground text-2xl font-semibold"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
            >
              {said}
              {said && words.now ? " " : ""}
              <Text className="text-muted">{words.now}</Text>
            </Text>
          </ScrollView>
        ) : null}
        <ToAddList heading={false} packs={0} rows={rows} onOpen={onOpen} onRemove={onRemove} />
      </SheetScrollView>
      <View className="items-center gap-3 px-4 pt-2 pb-6">
        {refused ? (
          <Text className="text-muted text-center text-sm" testID="pantry-mic-off">
            {text("micOff")}
          </Text>
        ) : (
          <LevelBars listening={on} />
        )}
        <View className="min-h-20 w-full flex-row items-center justify-center">
          <View className="absolute left-0">
            <IconButton
              icon="create-outline"
              label={text("typeInstead")}
              testID="pantry-type-instead"
              onPress={onType}
            />
          </View>
          {refused ? (
            <PillButton
              centred
              label={intl.formatMessage({ id: "common.photos.openSettings" })}
              testID="pantry-mic-settings"
              onPress={() => void Linking.openSettings()}
            />
          ) : (
            <Pressable
              accessibilityLabel={text(on ? "stopListening" : "speak")}
              accessibilityRole="button"
              accessibilityState={{ disabled: !on && phase !== "stopped" }}
              className={`size-20 items-center justify-center rounded-full ${
                on ? "bg-foreground border-default border-[6px]" : "bg-thumb shadow-sm"
              }`}
              disabled={!on && phase !== "stopped"}
              testID="pantry-listen-button"
              onPress={() => (on ? stop() : void start())}
            >
              {on ? (
                <View className="size-6 rounded-md" style={{ backgroundColor: background }} />
              ) : (
                <Ionicons color={foreground} name="mic-outline" size={30} />
              )}
            </Pressable>
          )}
        </View>
        {refused ? null : (
          <Text className="text-muted text-sm" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
            {on ? text("listening") : phase === "stopped" ? text("talkAgain") : " "}
          </Text>
        )}
      </View>
    </View>
  );
}
