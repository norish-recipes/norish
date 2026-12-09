import type { ViewerStep } from "@/lib/tab-routes";
import type { ComponentRef } from "react";
import type { LayoutRectangle } from "react-native";
import React, { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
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
}: {
  text: string;
  stepIndex: number;
  size: "page" | "cook";
  className: string;
  disableLinks?: boolean;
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
      <Text className={className}>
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

/** One step: a large numeral that ticks it off, its text, its Step Ingredients line and photos. */
const NUMERAL = "text-3xl leading-7 font-semibold tracking-tight tabular-nums";

function StepLine({
  step,
  number,
  done,
  first,
  lines,
  systemUsed,
  onToggle,
}: {
  step: Step;
  number: number;
  done: boolean;
  first: boolean;
  lines: Line[];
  systemUsed: string;
  onToggle: (number: number) => void;
}) {
  const intl = useIntl();
  const [accentForeground] = useThemeColor(["accent-foreground"] as const);
  const toggle = () => {
    lightImpact();
    onToggle(number);
  };

  return (
    // Not one button, so VoiceOver reaches the step's timer chips; the number is the toggle.
    <Pressable
      accessible={false}
      className={`flex-row gap-3 py-4 ${first ? "" : "border-separator border-t"}`}
      testID={`recipe-step-${number}`}
      onPress={toggle}
    >
      <Pressable
        accessibilityLabel={intl.formatMessage({ id: "recipes.cookMode.stepLabel" }, { number })}
        accessibilityRole="button"
        accessibilityState={{ selected: done }}
        className="min-w-7 items-center"
        hitSlop={8}
        testID={`recipe-step-${number}-toggle`}
        onPress={toggle}
      >
        {/* An unseen numeral sizes the column; the numeral and the tick swap by scale over it. */}
        <Text
          accessibilityElementsHidden
          className={`${NUMERAL} opacity-0`}
          importantForAccessibility="no-hide-descendants"
          maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
        >
          {number}
        </Text>
        <Animated.View
          key={done ? "check" : "number"}
          className="absolute inset-x-0 top-0 items-center"
          entering={SPRING_ZOOM_IN}
          exiting={SPRING_ZOOM_OUT}
        >
          {done ? (
            <View className="bg-accent mt-0.5 size-6 items-center justify-center rounded-full">
              <Ionicons color={accentForeground} name="checkmark" size={16} />
            </View>
          ) : (
            <Text className={`text-muted ${NUMERAL}`} maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
              {number}
            </Text>
          )}
        </Animated.View>
      </Pressable>
      <View className="min-w-0 flex-1 gap-2.5">
        <StepText
          // 28 pt lines leave room between timer chips that wrap onto lines of their own.
          className={`text-base leading-7 ${done ? "text-muted line-through" : "text-foreground"}`}
          disableLinks={done}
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

/** The Steps card: numbered steps with hairlines between, each ticking off. */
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
        {rows.map((row, index) =>
          row.kind === "heading" ? (
            <Text key={row.key} className="text-muted pt-4 pb-1 text-sm font-semibold">
              {row.text}
            </Text>
          ) : (
            <StepLine
              key={row.key}
              done={done.has(row.number)}
              first={index === 0 || rows[index - 1]?.kind === "heading"}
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
