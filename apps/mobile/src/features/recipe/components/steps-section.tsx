import type { ViewerStep } from "@/lib/tab-routes";
import type { ComponentRef, ReactNode } from "react";
import type { LayoutRectangle, TextProps } from "react-native";
import React, { useRef, useState } from "react";
import { I18nManager, Pressable, Text, View } from "react-native";
import { ServerImage } from "@/components/server-image";
import { lightImpact } from "@/lib/haptics";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";
import { toggled } from "@norish/shared/lib/toggled";

import { usePageRoutes } from "../hooks/use-page-routes";
import { useStepTimers } from "../hooks/use-step-timers";
import { imageItems } from "../utils/hero-items";
import { isHeadingRow, stepRows } from "../utils/recipe-rows";
import { rowHairline } from "../utils/row-hairline";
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
  textProps,
}: {
  text: string;
  stepIndex: number;
  size: "page" | "cook";
  className: string;
  disableLinks?: boolean;
  /** Written at the start of the sentence, as part of it. */
  lead?: ReactNode;
  textProps?: TextProps;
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
      <Text
        {...textProps}
        className={className}
        style={{ writingDirection: I18nManager.isRTL ? "rtl" : "ltr" }}
      >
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

/** One step, its number leading the sentence, which ticks it off; then its Step Ingredients
 * line and photos. */
function StepLine({
  step,
  number,
  done,
  hairline,
  first,
  last,
  lines,
  systemUsed,
  onToggle,
}: {
  step: Step;
  number: number;
  done: boolean;
  /** The class that parts it from the row above. */
  hairline: string;
  first: boolean;
  last: boolean;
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
    // Not one button, so VoiceOver reaches the step's timer chips; the sentence is the toggle.
    <Pressable
      accessible={false}
      className={`${hairline} ${first ? "pt-2" : "pt-3.5"} ${last ? "" : "pb-3.5"}`}
      testID={`recipe-step-${number}`}
      onPress={toggle}
    >
      {/* The app's muted ink reads as text, so a done step fades, as a ticked line does. */}
      <View className={`gap-2.5 ${done ? "opacity-50" : ""}`}>
        <StepText
          // 28 pt lines leave room between timer chips that wrap onto lines of their own.
          className={`text-base leading-7 ${done ? "text-muted line-through" : "text-foreground"}`}
          disableLinks={done}
          lead={
            <Text
              className={`font-semibold tabular-nums ${done ? "text-muted" : "text-accent-text"}`}
            >{`${number}. `}</Text>
          }
          size="page"
          stepIndex={number - 1}
          text={step.step}
          textProps={{
            accessibilityRole: "button",
            accessibilityState: { selected: done },
            suppressHighlighting: true,
            testID: `recipe-step-${number}-toggle`,
            onPress: toggle,
          }}
        />
        {step.stepIngredients?.length ? (
          <StepIngredientsLine lines={lines} refs={step.stepIngredients} systemUsed={systemUsed} />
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

/** The Steps card: numbered steps parted by hairlines, each ticking off. */
export function StepsSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const lines = usePageIngredients();
  const [done, setDone] = useState<ReadonlySet<number>>(() => new Set());
  const rows = stepRows(recipe.steps ?? [], recipe.systemUsed ?? "metric");
  const toggle = (number: number) => setDone(toggled(done, number));

  if (rows.length === 0) return null;

  return (
    <SectionCard name={intl.formatMessage({ id: "recipes.detail.steps" })} testID="recipe-steps">
      <View>
        {rows.map((row, position) =>
          row.kind === "heading" ? (
            <Text
              key={row.key}
              className={`text-muted pb-1 text-sm font-semibold ${position === 0 ? "pt-2" : "pt-4"}`}
            >
              {row.text}
            </Text>
          ) : (
            <StepLine
              key={row.key}
              done={done.has(row.number)}
              first={position === 0}
              hairline={rowHairline(rows, position, isHeadingRow)}
              last={position === rows.length - 1}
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
