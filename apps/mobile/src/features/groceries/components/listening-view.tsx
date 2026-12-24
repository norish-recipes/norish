import type { ScrollViewInstance } from "react-native";
import React, { useRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { ChoiceMenu } from "@/components/choice-menu";
import { Ionicons } from "@/components/icon";
import { iconCircle } from "@/components/icon-button";
import { PillButton } from "@/components/pill-button";
import { SheetScrollView } from "@/components/sheet";
import { SliceHairline } from "@/components/slice-row";
import { useTokenColor } from "@/hooks/use-token-color";
import { QUIET_LEVEL, useSpeechLevel } from "@/lib/speech-level-store";
import { DISPLAY_TEXT_SCALE, PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useIntl } from "react-intl";

import type { ToAddFood, ToAddRow } from "@norish/shared-react/groceries";
import { languageOf } from "@norish/shared/lib/spoken-languages";

import type { useListening } from "../hooks/use-listening";
import type { SpokenLanguage } from "../hooks/use-spoken-language";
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

/** The words of a phrase that could not be read, as the list's last rows, and Try again. */
function UnreadRow({
  words,
  first,
  onTryAgain,
}: {
  words: string;
  first: boolean;
  onTryAgain: () => void;
}) {
  const intl = useIntl();
  const warning = useTokenColor("warning");

  return (
    <View testID="pantry-unread">
      <SliceHairline first={first} />
      <View className="min-h-14 flex-row items-center gap-3 px-3.5 py-2">
        <View className="bg-thumb size-9 items-center justify-center rounded-full">
          <Ionicons color={warning} name="alert-circle-outline" size={22} />
        </View>
        <View accessible className="min-w-0 flex-1">
          <Text className="text-foreground text-base">
            {intl.formatMessage({ id: "groceries.pantry.partUnread" })}
          </Text>
          <Text className="text-muted text-sm">{words}</Text>
        </View>
        <PillButton
          centred
          compact
          hitSlop={{ top: 5, bottom: 5 }}
          label={intl.formatMessage({ id: "common.errorPage.retry" })}
          testID="pantry-try-again"
          onPress={onTryAgain}
        />
      </View>
    </View>
  );
}

/** The language spoken, by its code, opening the list of those this iPhone hears. */
function LanguageButton({ spoken, onChosen }: { spoken: SpokenLanguage; onChosen: () => void }) {
  const intl = useIntl();
  const { language, languages, choose } = spoken;

  return (
    <ChoiceMenu
      label={intl.formatMessage({ id: "common.language.title" })}
      optionLabel={(code) => languages.find((one) => one.code === code)?.name ?? code}
      options={languages.map(({ code }) => code)}
      testID="pantry-language"
      value={language}
      onChange={(code) => {
        choose(code);
        onChosen();
      }}
    >
      <View className={iconCircle("field")}>
        <Text
          className="text-foreground text-[15px] font-semibold"
          maxFontSizeMultiplier={PILL_TEXT_SCALE}
        >
          {language.toUpperCase()}
        </Text>
      </View>
    </ChoiceMenu>
  );
}

/** Speaking in an Add sheet: the words as heard, green once they are a food, and the "to add" list
 * as they are read, each scrolling by itself, over the big button that stops and starts listening. */
export function ListeningView({
  listening,
  spoken,
  rows,
  iconOf,
  onOpen,
  onRemove,
}: {
  listening: ReturnType<typeof useListening>;
  spoken: SpokenLanguage;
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
  const { phase, phrases, start, stop } = listening;
  const on = phase === "listening";
  const unread = phrases.filter((phrase) => phrase.unread !== null);
  const reading = phrases.some((phrase) => phrase.reading);
  const appLanguage = languageOf(intl.locale);
  const readPlainly = rows.some(({ group }) => group && listening.plainGroups.includes(group));
  const note =
    phase === "stopped" && listening.noFoods
      ? "groceries.pantry.noFoods"
      : (listening.modelLine ?? (readPlainly ? "groceries.pantry.readPlain" : null));

  return (
    <View className="flex-1" testID="pantry-listening">
      {phrases.length > 0 ? (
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
            // The words alone, without the spinner among them.
            accessibilityLabel={phrases
              .map(({ words }) => words.map(({ word }) => word).join(" "))
              .join(" ")}
            accessibilityValue={reading ? { text: text("processing") } : undefined}
            className="text-muted/70 text-2xl font-semibold"
            maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
          >
            {phrases.map((phrase, at) => (
              <Text key={phrase.group}>
                {at > 0 ? " " : ""}
                {phrase.words.map(({ word, used }, k) => (
                  <Text
                    key={`${k} ${word}`}
                    className={used ? "text-accent dark:text-accent-text" : ""}
                  >
                    {k > 0 ? " " : ""}
                    {word}
                  </Text>
                ))}
                {phrase.reading ? (
                  <>
                    {"  "}
                    <ActivityIndicator size="small" />
                  </>
                ) : null}
              </Text>
            ))}
          </Text>
        </ScrollView>
      ) : null}
      <SheetScrollView nested contentClassName="gap-3" testID="pantry-heard-foods">
        <ToAddList
          markNew
          heading={false}
          iconOf={iconOf}
          packs={0}
          rows={rows}
          onOpen={onOpen}
          onRemove={onRemove}
        >
          {unread.length > 0
            ? unread.map((phrase, at) => (
                <UnreadRow
                  key={phrase.group}
                  first={rows.length === 0 && at === 0}
                  words={phrase.unread ?? ""}
                  onTryAgain={() => listening.tryAgain(phrase.group)}
                />
              ))
            : null}
        </ToAddList>
        {note && phase !== "refused" && phase !== "turned-down" ? (
          <View className="flex-row gap-2" testID="pantry-speak-note">
            <Ionicons color={muted} name="information-circle-outline" size={18} />
            <Text className="text-muted flex-1 text-sm" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
              {intl.formatMessage({ id: note })}
            </Text>
          </View>
        ) : null}
      </SheetScrollView>
      <View className="items-center gap-3 px-4 pt-2 pb-6">
        {phase === "refused" ? (
          <SettingsRefusal line={text("micOff")} testID="pantry-mic" />
        ) : phase === "turned-down" ? (
          // Settings opens only the app's own page, so no button: the line says where to go.
          <View className="min-h-20 w-full flex-row items-center gap-4">
            <LanguageButton spoken={spoken} onChosen={listening.languageChosen} />
            <Text
              className="text-muted flex-1 text-sm"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              testID="pantry-dictation-off"
            >
              {intl.formatMessage(
                { id: "groceries.pantry.dictationOff" },
                {
                  language: new Intl.DisplayNames([appLanguage], { type: "language" }).of(
                    spoken.language
                  ),
                }
              )}
            </Text>
          </View>
        ) : (
          <>
            <LevelBars listening={on} />
            <View className="flex-row items-center gap-7">
              <LanguageButton spoken={spoken} onChosen={listening.languageChosen} />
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
              {/* As wide as the language button, so the mic stays in the middle. */}
              <View className="size-12" />
            </View>
            <Text className="text-muted text-sm" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
              {on ? text("listening") : phase === "stopped" ? text("talkAgain") : " "}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}
