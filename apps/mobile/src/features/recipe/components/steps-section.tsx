import type { ViewerStep } from "@/lib/tab-routes";
import type { ComponentRef } from "react";
import type { LayoutRectangle } from "react-native";
import React, { useRef, useState } from "react";
import { I18nManager, Pressable, Text, View } from "react-native";
import { ServerImage } from "@/components/server-image";
import { lightImpact } from "@/lib/haptics";
import { DISPLAY_TEXT_SCALE } from "@/lib/text-scale";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";
import { toggled } from "@norish/shared/lib/toggled";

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
      {/* Written in the layout's direction, as the web's page is, whatever the step's language. */}
      <Text className={className} style={{ writingDirection: I18nManager.isRTL ? "rtl" : "ltr" }}>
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

/** The line box is taller than the numeral, or its top is cut off. */
const NUMERAL = "text-[40px] leading-[48px] font-semibold tracking-tight tabular-nums";

/** One step: its number over "of N", which ticks it off, then its text, Step Ingredients line
 * and photos. */
function StepLine({
  step,
  number,
  total,
  done,
  lines,
  systemUsed,
  onToggle,
}: {
  step: Step;
  number: number;
  total: number;
  done: boolean;
  lines: Line[];
  systemUsed: string;
  onToggle: (number: number) => void;
}) {
  const intl = useIntl();
  const toggle = () => {
    lightImpact();
    onToggle(number);
  };

  return (
    // Not one button, so VoiceOver reaches the step's timer chips; the number is the toggle.
    <Pressable
      accessible={false}
      className="py-3.5"
      testID={`recipe-step-${number}`}
      onPress={toggle}
    >
      <View className="gap-2.5">
        <Pressable
          accessibilityLabel={intl.formatMessage(
            { id: "recipes.detail.stepOfTotal" },
            { number, total }
          )}
          accessibilityRole="button"
          accessibilityState={{ selected: done }}
          className="flex-row items-baseline gap-1.5 self-start"
          testID={`recipe-step-${number}-toggle`}
          onPress={toggle}
        >
          <Text
            className={`${NUMERAL} ${done ? "text-muted" : "text-accent-text"}`}
            maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
          >
            {number}
          </Text>
          <Text
            className="text-muted text-base font-medium"
            maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
          >
            {intl.formatMessage({ id: "recipes.detail.stepOf" }, { total })}
          </Text>
        </Pressable>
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
          <View className={done ? "opacity-50" : ""}>
            <StepPhotos
              images={step.images}
              label={intl.formatMessage({ id: "recipes.detail.stepPhoto" })}
              step={{ order: step.order }}
            />
          </View>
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
  const total = rows.filter((row) => row.kind === "step").length;
  const toggle = (number: number) => setDone(toggled(done, number));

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
              total={total}
              onToggle={toggle}
            />
          )
        )}
      </View>
    </SectionCard>
  );
}
