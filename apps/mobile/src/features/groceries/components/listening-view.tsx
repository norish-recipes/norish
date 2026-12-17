import type { ScrollViewInstance } from "react-native";
import React, { useRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { SheetScrollView } from "@/components/sheet";
import { useTokenColor } from "@/hooks/use-token-color";
import { QUIET_LEVEL, useSpeechLevel } from "@/lib/speech-level-store";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

import type { ToAddFood, ToAddRow } from "@norish/shared-react/groceries";

import type { useListening } from "../hooks/use-listening";
import { SettingsRefusal } from "./settings-refusal";
import { ToAddList } from "./to-add-list";

/** Each bar's share of the level, so the bars rise as a wave rather than a block. */
const BAR_SHARES = [0.35, 0.6, 0.85, 0.5, 1, 0.7, 0.9, 0.55, 0.3];

/** The input level as bars while listening, a row of dots once stopped. */
function LevelBars({ listening }: { listening: boolean }) {
  const level = useSpeechLevel((state) => (listening ? state.level : QUIET_LEVEL));
  const loud = Math.min(Math.max((level - QUIET_LEVEL) / (10 - QUIET_LEVEL), 0), 1);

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

/** Speaking in the Add sheet: the words as heard and the "to add" list as they are read, each
 * scrolling by itself, over the big button that stops and starts listening. */
export function ListeningView({
  listening,
  modelLine,
  rows,
  iconOf,
  onOpen,
  onRemove,
}: {
  listening: ReturnType<typeof useListening>;
  /** Why what is said is read word for word, where the reader can do something about it. */
  modelLine: string | null;
  rows: readonly ToAddRow[];
  iconOf: (food: ToAddFood) => string | null;
  onOpen: (row: ToAddRow) => void;
  onRemove: (row: ToAddRow) => void;
}) {
  const intl = useIntl();
  const background = useTokenColor("background");
  const foreground = useTokenColor("foreground");
  const muted = useTokenColor("muted");
  const wordsRef = useRef<ScrollViewInstance>(null);
  const text = (id: string) => intl.formatMessage({ id: `groceries.pantry.${id}` });
  const { phase, words, checking, start, stop } = listening;
  const on = phase === "listening";
  const refused = phase === "refused" || phase === "turned-down";
  const language = intl.locale.split("-")[0]!;
  const said = words.said.join(" ");

  return (
    <View className="flex-1" testID="pantry-listening">
      {said || words.now ? (
        // At most five lines, kept at the newest words.
        <ScrollView
          ref={wordsRef}
          className="mt-1 mb-3 max-h-40 grow-0"
          contentContainerClassName="px-4"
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
      <SheetScrollView nested testID="pantry-heard-foods">
        <ToAddList
          heading={false}
          iconOf={iconOf}
          packs={0}
          rows={rows}
          onOpen={onOpen}
          onRemove={onRemove}
        />
      </SheetScrollView>
      <View className="items-center gap-3 px-4 pt-2 pb-6">
        {refused ? null : <LevelBars listening={on} />}
        <View className="min-h-20 w-full flex-row items-center justify-center">
          {phase === "refused" ? (
            <SettingsRefusal line={text("micOff")} testID="pantry-mic" />
          ) : phase === "turned-down" ? (
            // Settings opens only the app's own page, so no button: the line says where to go.
            <Text
              className="text-muted text-center text-sm"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              testID="pantry-dictation-off"
            >
              {intl.formatMessage(
                { id: "groceries.pantry.dictationOff" },
                { language: new Intl.DisplayNames([language], { type: "language" }).of(language) }
              )}
            </Text>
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
          <View className="flex-row items-center gap-2">
            {checking ? <ActivityIndicator size="small" testID="pantry-checking" /> : null}
            <Text className="text-muted text-sm" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
              {checking
                ? text("checkingFoods")
                : on
                  ? text("listening")
                  : phase === "stopped"
                    ? text("talkAgain")
                    : " "}
            </Text>
          </View>
        )}
        {modelLine && !refused ? (
          <View className="w-full flex-row gap-2 pt-2" testID="pantry-model-line">
            <Ionicons color={muted} name="information-circle-outline" size={16} />
            <Text className="text-muted flex-1 text-sm" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
              {modelLine}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
