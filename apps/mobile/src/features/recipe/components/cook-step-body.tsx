import React from "react";
import { Text, View } from "react-native";
import { plainText } from "@/lib/plain-text";
import { useWindowLayout } from "@/lib/window-layout";
import { useIntl } from "react-intl";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";
import { useLoadedPageRecipe, usePageIngredients } from "@norish/shared-react/recipes";

import { StepIngredientsLine } from "./step-ingredients-line";
import { StepPhotos, StepText } from "./steps-section";

const STEP_TEXT = "text-foreground text-[28px] leading-[44px] font-medium tracking-[-0.3px]";

/** A step's Step Ingredients as the page lists them, at cook mode's size; unfolded or half open
 * they are listed apart from the step instead. */
function CookStepIngredients({ step }: { step: ResolvedCookingModeStep }) {
  const recipe = useLoadedPageRecipe();
  const lines = usePageIngredients();
  const { cookSplit } = useWindowLayout();

  if (cookSplit) return null;

  return (
    <StepIngredientsLine
      large
      lines={lines}
      refs={step.stepIngredients}
      systemUsed={recipe.systemUsed ?? "metric"}
    />
  );
}

/** A cook mode step at full size: heading, text, Step Ingredients and photos. */
export function StepBody({ step }: { step: ResolvedCookingModeStep }) {
  const intl = useIntl();

  return (
    <View className="gap-5 py-2">
      {step.heading ? (
        <Text className="text-accent-text text-[15px] font-semibold">{step.heading}</Text>
      ) : null}
      <StepText
        className={STEP_TEXT}
        size="cook"
        stepIndex={step.stepNumber - 1}
        text={step.text}
      />
      <CookStepIngredients step={step} />
      {step.images.length > 0 ? (
        <StepPhotos
          images={step.images}
          label={intl.formatMessage({ id: "recipes.detail.stepPhoto" })}
          step={{ stepNumber: step.stepNumber }}
        />
      ) : null}
    </View>
  );
}

/** A step as its peek: two lines of text and its Step Ingredients line, which the peek's own
 * press takes, so it pages to the step rather than opening the line. */
export function PeekBody({ step }: { step: ResolvedCookingModeStep }) {
  return (
    <View className="gap-3 py-3">
      <Text className={STEP_TEXT} numberOfLines={2}>
        {plainText(step.text)}
      </Text>
      <View style={{ pointerEvents: "none" }}>
        <CookStepIngredients step={step} />
      </View>
    </View>
  );
}
