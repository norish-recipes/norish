import type { ViewerStep } from "@/lib/tab-routes";
import type { ComponentRef, ReactNode } from "react";
import type { LayoutRectangle } from "react-native";
import React, { useRef, useState } from "react";
import { I18nManager, Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { Ionicons } from "@/components/icon";
import { ServerImage } from "@/components/server-image";
import { lightImpact } from "@/lib/haptics";
import { SPRING_ZOOM_IN, SPRING_ZOOM_OUT } from "@/lib/motion/layout";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";

import { usePageRoutes } from "../hooks/use-page-routes";
import { useStepTimers } from "../hooks/use-step-timers";
import { imageItems } from "../utils/hero-items";
import { stepRows } from "../utils/recipe-rows";
import { InlineMarkdown } from "./inline-markdown";
import { SectionCard } from "./section-card";
import { StepIngredientsLine } from "./step-ingredients-line";
import { TimerChip, TimerChipButton } from "./timer-chip";

type Recipe = ReturnType<typeof useLoadedPageRecipe>;
type Step = Recipe["steps"][number];
type Line = ReturnType<typeof usePageIngredients>[number];

/** A step's own photos as small thumbnails; one opens the viewer on it. */
export function StepPhotos({
  images,
  label,
  step,
}: {
  images: { image: string }[];
  label: string;
  step: ViewerStep;
}) {
  const router = useRouter();
  const routes = usePageRoutes();

  return (
    <View className="flex-row flex-wrap gap-2">
      {imageItems(images).map((item, index) => (
        <Pressable
          key={item.key}
          accessibilityLabel={`${label} ${index + 1}`}
          accessibilityRole="button"
          onPress={() => router.push(routes.viewer(index, step))}
        >
          <ServerImage
            className="bg-default size-16 rounded-lg"
            contentFit="cover"
            path={item.path}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** A step's text with its durations as timer chips; `stepIndex` counts steps, not headings, from 0. */
export function StepText({
  text,
  stepIndex,
  size,
  className,
  disableLinks = false,
  lead,
}: {
  text: string;
  stepIndex: number;
  size: "page" | "cook";
  className: string;
  disableLinks?: boolean;
  /** Drawn inline before the text, on its first line. */
  lead?: ReactNode;
}) {
  const { matches, marked } = useStepTimers(text);
  const [frames, setFrames] = useState<ReadonlyMap<number, LayoutRectangle>>(() => new Map());
  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const [layouts, setLayouts] = useState(0);
  // Kept when unchanged, so a chip measuring itself on every commit settles.
  const place = (index: number, frame: LayoutRectangle) =>
    setFrames((prev) => {
      const last = prev.get(index);

      const same =
        last?.x === frame.x &&
        last.y === frame.y &&
        last.width === frame.width &&
        last.height === frame.height;

      return same ? prev : new Map(prev).set(index, frame);
    });

  return (
    <View ref={containerRef} onLayout={() => setLayouts((count) => count + 1)}>
      {/* Written in the layout's direction, as the web's page is: a step in a language read the
          other way still opens its first line at the numeral. */}
      <Text className={className} style={{ writingDirection: I18nManager.isRTL ? "rtl" : "ltr" }}>
        {/* iOS takes the line height from the first character, and an inline view has none. */}
        {lead ? "\u2060" : null}
        {lead}
        <InlineMarkdown
          disableLinks={disableLinks}
          renderTimer={(index) => {
            const match = matches[index];

            return match ? (
              <TimerChip
                index={index}
                layouts={layouts}
                match={match}
                size={size}
                stepIndex={stepIndex}
                withinRef={containerRef}
                onPlace={(frame) => place(index, frame)}
              />
            ) : null;
          }}
          text={marked}
        />
      </Text>
      {matches.map((match, index) => {
        const frame = frames.get(index);

        return frame ? (
          <TimerChipButton
            key={match.startIndex}
            frame={frame}
            index={index}
            match={match}
            size={size}
            stepIndex={stepIndex}
          />
        ) : null;
      })}
    </View>
  );
}

const NUMERAL = "text-3xl leading-7 font-semibold tracking-tight tabular-nums";
/** The step text's line height (`leading-7`), before Dynamic Type scales it. */
const STEP_LINE = 28;

/** An unseen numeral, so a box takes the width the numeral or the tick needs. */
function NumeralSpace({ number }: { number: number }) {
  return (
    <Text
      accessibilityElementsHidden
      className={`${NUMERAL} opacity-0`}
      importantForAccessibility="no-hide-descendants"
      maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
    >
      {number}
    </Text>
  );
}

/** One step: a large numeral that ticks it off and starts its text, its Step Ingredients line
 * and photos. */
function StepLine({
  step,
  number,
  done,
  lines,
  systemUsed,
  onToggle,
}: {
  step: Step;
  number: number;
  done: boolean;
  lines: Line[];
  systemUsed: string;
  onToggle: (number: number) => void;
}) {
  const intl = useIntl();
  const [accentForeground] = useThemeColor(["accent-foreground"] as const);
  const { fontScale } = useWindowDimensions();
  const toggle = () => {
    lightImpact();
    onToggle(number);
  };

  return (
    // Not one button, so VoiceOver reaches the step's timer chips; the number is the toggle.
    <Pressable
      accessible={false}
      className="py-4"
      testID={`recipe-step-${number}`}
      onPress={toggle}
    >
      <View className="gap-2.5">
        {/* Centred on the text's first line, where its zero-height space keeps the numeral's room;
            the numeral stops growing before the text does. */}
        <Pressable
          accessibilityLabel={intl.formatMessage({ id: "recipes.cookMode.stepLabel" }, { number })}
          accessibilityRole="button"
          accessibilityState={{ selected: done }}
          className="absolute start-0 top-0 z-10 min-w-6 items-center justify-center"
          hitSlop={8}
          style={{ height: STEP_LINE * fontScale }}
          testID={`recipe-step-${number}-toggle`}
          onPress={toggle}
        >
          <NumeralSpace number={number} />
          <Animated.View
            key={done ? "check" : "number"}
            className="absolute inset-0 items-center justify-center"
            entering={SPRING_ZOOM_IN}
            exiting={SPRING_ZOOM_OUT}
          >
            {done ? (
              <View className="bg-accent size-6 items-center justify-center rounded-full">
                <Ionicons color={accentForeground} name="checkmark" size={16} />
              </View>
            ) : (
              <Text className={`text-muted ${NUMERAL}`} maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
                {number}
              </Text>
            )}
          </Animated.View>
        </Pressable>
        <StepText
          // 28 pt lines leave room between timer chips that wrap onto lines of their own.
          className={`text-base leading-7 ${done ? "text-muted line-through" : "text-foreground"}`}
          disableLinks={done}
          lead={
            <View className="h-0 overflow-hidden pe-2.5" testID={`recipe-step-${number}-lead`}>
              {/* Outside the gap, so the room is the tick's or the numeral's, whichever is wider. */}
              <View className="min-w-6">
                <NumeralSpace number={number} />
              </View>
            </View>
          }
          size="page"
          stepIndex={number - 1}
          text={step.step}
        />
        {step.stepIngredients?.length ? (
          <View className={done ? "opacity-50" : ""}>
            <StepIngredientsLine
              lines={lines}
              refs={step.stepIngredients}
              systemUsed={systemUsed}
            />
          </View>
        ) : null}
        {step.images && step.images.length > 0 ? (
          <StepPhotos
            images={step.images}
            label={intl.formatMessage({ id: "recipes.detail.stepPhoto" })}
            step={{ order: step.order }}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

/** The Steps card: numbered steps set apart by space, each ticking off. */
export function StepsSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const lines = usePageIngredients();
  const [done, setDone] = useState<ReadonlySet<number>>(() => new Set());
  const rows = stepRows(recipe.steps ?? [], recipe.systemUsed ?? "metric");
  const toggle = (number: number) => {
    const next = new Set(done);

    if (!next.delete(number)) next.add(number);
    setDone(next);
  };

  if (rows.length === 0) return null;

  return (
    <SectionCard testID="recipe-steps" title={intl.formatMessage({ id: "recipes.detail.steps" })}>
      <View>
        {rows.map((row) =>
          row.kind === "heading" ? (
            <Text key={row.key} className="text-muted pt-4 pb-1 text-sm font-semibold">
              {row.text}
            </Text>
          ) : (
            <StepLine
              key={row.key}
              done={done.has(row.number)}
              lines={lines}
              number={row.number}
              step={row.step}
              systemUsed={recipe.systemUsed ?? "metric"}
              onToggle={toggle}
            />
          )
        )}
      </View>
    </SectionCard>
  );
}
