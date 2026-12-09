import type { ReactNode } from "react";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AnimatedNumber } from "@/components/animated-number";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { Stepper } from "@/components/stepper";
import { plainText } from "@/lib/plain-text";
import { DISPLAY_TEXT_SCALE, PILL_TEXT_SCALE } from "@/lib/text-scale";
import { Skeleton, useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { NutritionFigures } from "@norish/shared-react/recipes";
import type { MacroKey, ReferenceIntakeNutrient } from "@norish/shared/lib/nutrition-macros";
import type { WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";
import {
  nutritionDetails,
  nutritionShown,
  useLoadedPageRecipe,
  usePageEnrichment,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";
import { EXTRA_NUTRIENT_UNITS } from "@norish/shared/contracts/nutrients";
import {
  ADULT_REFERENCE_INTAKE,
  percentOfReferenceIntake,
} from "@norish/shared/lib/nutrition-macros";
import { workedOutSources } from "@norish/shared/lib/recipe-nutrition";

import { aroundCount } from "../utils/portions-label";
import { SplitBar } from "./split-bar";
import { SectionCard } from "./tint";

const REASON_KEYS = {
  seasoning: "seasoning",
  "no-amount": "noAmount",
  "no-size": "noSize",
  "no-numbers": "noNumbers",
  "no-spoon-weight": "noSpoonWeight",
  "no-piece-weight": "noPieceWeight",
} as const;

const MACRO_COLORS: Record<MacroKey, string> = {
  fat: "bg-nutrition-fat",
  carbs: "bg-nutrition-carbs",
  protein: "bg-nutrition-protein",
};

/** Each reference intake's unit, for "of 2,000 kcal". */
const INTAKE_UNITS: Record<ReferenceIntakeNutrient, string> = {
  calories: "kcal",
  fat: "g",
  carbs: "g",
  protein: "g",
  ...EXTRA_NUTRIENT_UNITS,
};

/** "2 portions" with the 2 rolling and the word still. */
function PortionsLabel({ portions }: { portions: number }) {
  const intl = useIntl();
  const label = intl.formatMessage({ id: "recipes.nutrition.portions" }, { count: portions });
  const around = aroundCount(label, intl.formatNumber(portions));
  // The stepper is a 44 pt pill.
  const text = {
    className: "text-foreground text-sm font-semibold",
    maxFontSizeMultiplier: PILL_TEXT_SCALE,
  };

  return (
    <View className="min-w-14 flex-row items-center justify-center">
      {around ? (
        <>
          {around[0] ? <Text {...text}>{around[0]}</Text> : null}
          <AnimatedNumber {...text} value={intl.formatNumber(portions)} />
          {around[1] ? <Text {...text}>{around[1]}</Text> : null}
        </>
      ) : (
        <Text {...text}>{label}</Text>
      )}
    </View>
  );
}

/** One row of the open Details: its name, then what it holds. */
function DetailRow({
  label,
  sub,
  children,
  testID,
}: {
  label: string;
  sub: boolean;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      className={`flex-row items-baseline justify-between gap-3 py-0.5 ${sub ? "pl-4" : ""}`}
      testID={testID}
    >
      <Text className={`min-w-0 shrink text-sm ${sub ? "text-muted" : "text-foreground"}`}>
        {label}
      </Text>
      <View className="flex-row items-baseline">{children}</View>
    </View>
  );
}

/** A worked-out total's end of Details: the lines it left out and why, and its sources. */
function WorkedOutNotes({ workedOut }: { workedOut: WorkedOutNutrition }) {
  const intl = useIntl();
  const sources = workedOutSources(
    workedOut,
    intl.formatMessage({ id: "recipes.nutrition.householdNumbers" })
  );

  return (
    <View className="gap-2">
      {workedOut.leftOut.length > 0 ? (
        <View className="gap-1">
          <Text className="text-muted text-xs font-semibold" testID="nutrition-left-out-count">
            {`* ${intl.formatMessage(
              { id: "recipes.nutrition.leftOut" },
              { count: workedOut.leftOut.length }
            )}`}
          </Text>
          {workedOut.leftOut.map(({ lineId, name, reason, estimatedByAI }) => (
            <View key={lineId} className="flex-row flex-wrap items-baseline gap-x-2">
              <Text className="text-foreground text-sm">{plainText(name)}</Text>
              <Text className="text-muted text-xs">
                {intl.formatMessage({
                  id: estimatedByAI
                    ? "recipes.nutrition.estimatedByAI"
                    : `recipes.nutrition.reasons.${REASON_KEYS[reason]}`,
                })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-muted text-xs" testID="nutrition-credit">
        {intl.formatMessage(
          { id: "recipes.nutrition.workedOutFrom" },
          { sources: intl.formatList(sources, { type: "conjunction" }) }
        )}
      </Text>
    </View>
  );
}

/** The calories large, one bar split by each macro's calories with its grams beneath, and the
 * rest behind Details; `marked` stars a worked-out total that left lines out. */
function NutritionBody({
  figures,
  portions,
  marked,
  estimated,
  workedOut,
}: {
  figures: NutritionFigures;
  portions: number;
  marked: boolean;
  estimated: boolean;
  workedOut: WorkedOutNutrition | null;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [muted] = useThemeColor(["muted"] as const);
  const { segments, values, rows, starNote } = nutritionDetails(figures, portions, marked);
  const name = (key: ReferenceIntakeNutrient) =>
    intl.formatMessage({ id: `recipes.nutrition.${key}` });
  const percent = (nutrient: ReferenceIntakeNutrient, amount: number) =>
    intl.formatMessage(
      { id: "recipes.nutrition.percentOfReference" },
      {
        percent: percentOfReferenceIntake(nutrient, amount),
        amount: `${intl.formatNumber(ADULT_REFERENCE_INTAKE[nutrient])} ${INTAKE_UNITS[nutrient]}`,
      }
    );

  return (
    <View className="gap-4">
      <View className="flex-row items-center justify-between gap-3">
        {values.calories != null ? (
          <View className="flex-row items-baseline gap-1.5" testID="nutrition-calories">
            <AnimatedNumber
              className="text-foreground text-5xl font-semibold tracking-tight"
              maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}
              value={String(Math.round(values.calories))}
            />
            {marked ? (
              <Text className="text-muted text-2xl" maxFontSizeMultiplier={DISPLAY_TEXT_SCALE}>
                *
              </Text>
            ) : null}
            <Text className="text-muted text-base font-medium">kcal</Text>
          </View>
        ) : (
          <View />
        )}
        {estimated ? (
          <Pill size="tag" testID="nutrition-estimated">
            {intl.formatMessage({ id: "recipes.nutrition.estimated" })}
          </Pill>
        ) : null}
      </View>

      {segments.length > 0 ? (
        <SplitBar
          label={intl.formatMessage(
            { id: "recipes.nutrition.barLabel" },
            {
              shares: intl.formatList(
                segments.map((segment) => `${name(segment.key)} ${segment.percent}%`),
                { type: "conjunction" }
              ),
            }
          )}
          segments={segments.map((segment) => ({
            key: segment.key,
            weight: segment.percent,
            colorClassName: MACRO_COLORS[segment.key],
            name: name(segment.key),
            value: (
              <View className="flex-row items-baseline">
                <AnimatedNumber
                  className="text-foreground text-sm font-semibold"
                  value={String(Math.round(values[segment.key] ?? 0))}
                />
                <Text className="text-foreground text-sm font-semibold"> g</Text>
              </View>
            ),
            testID: `nutrition-bar-${segment.key}`,
          }))}
        />
      ) : null}

      <View className="border-separator border-t">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          className="min-h-11 flex-row items-center justify-between"
          testID="nutrition-details-toggle"
          onPress={() => setOpen(!open)}
        >
          <Text className="text-foreground text-sm font-medium">
            {intl.formatMessage({ id: "recipes.nutrition.details" })}
          </Text>
          <Ionicons color={muted} name={open ? "chevron-up" : "chevron-down"} size={16} />
        </Pressable>
        {open ? (
          <View className="gap-4 pb-1" testID="nutrition-details">
            <View>
              {rows.map((row) => (
                <DetailRow
                  key={row.nutrient}
                  label={name(row.nutrient)}
                  sub={row.sub}
                  testID={`nutrition-${row.nutrient}-row`}
                >
                  {row.shown ? (
                    <Text className="text-foreground text-sm">
                      {`${intl.formatNumber(row.shown.value)}${row.shown.partial ? "*" : ""} ${row.shown.unit}`}
                    </Text>
                  ) : null}
                  <Text className="text-muted ml-2 text-sm">
                    {percent(row.nutrient, row.amount)}
                  </Text>
                </DetailRow>
              ))}
            </View>
            {starNote ? (
              <Text className="text-muted text-xs" testID="nutrition-star-note">
                {`* ${intl.formatMessage({ id: "recipes.nutrition.starredMayBeHigher" })}`}
              </Text>
            ) : null}
            <Text className="text-muted text-xs">
              {intl.formatMessage(
                { id: "recipes.nutrition.referenceIntake" },
                { calories: ADULT_REFERENCE_INTAKE.calories }
              )}
            </Text>
            {workedOut ? <WorkedOutNotes workedOut={workedOut} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Nutrition: stored values, else the total worked out from the lines; portions scale it. */
export function NutritionSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();
  const { nutrition: workedOut, isLoading } = useWorkedOutNutrition(recipe);
  const [portions, setPortions] = useState(1);
  const { stored, shown } = nutritionShown(recipe, workedOut);
  const estimating = enrichment.isBusy("nutrition-estimation");

  if (!shown && !estimating && !isLoading) return null;

  const fromLines = stored ? null : workedOut;
  const step = (next: number) => setPortions(Math.max(1, portions + next));

  return (
    <SectionCard
      right={
        shown && !estimating ? (
          <Stepper
            canDecrement={portions > 1}
            decreaseLabel={intl.formatMessage({ id: "recipes.nutrition.decreasePortions" })}
            increaseLabel={intl.formatMessage({ id: "recipes.nutrition.increasePortions" })}
            testID="recipe-portions"
            onDecrement={() => step(-1)}
            onIncrement={() => step(1)}
          >
            <PortionsLabel portions={portions} />
          </Stepper>
        ) : null
      }
      testID="recipe-nutrition"
      title={intl.formatMessage({ id: "recipes.nutrition.title" })}
    >
      {estimating ? (
        <Text className="text-muted py-6 text-center text-sm">
          {intl.formatMessage({ id: "recipes.actions.estimatingNutrition" })}
        </Text>
      ) : !shown ? (
        <Skeleton className="h-24 w-full rounded-2xl" testID="recipe-nutrition-loading" />
      ) : (
        <NutritionBody
          estimated={fromLines?.estimated ?? false}
          figures={shown}
          marked={(fromLines?.leftOut.length ?? 0) > 0}
          portions={portions}
          workedOut={fromLines}
        />
      )}
    </SectionCard>
  );
}
