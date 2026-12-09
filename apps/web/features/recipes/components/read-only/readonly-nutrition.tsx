"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { useFormatter, useTranslations } from "next-intl";

import type { ExtraNutrient, ExtraNutrients } from "@norish/shared/contracts/nutrients";
import type { MacroKey, ReferenceIntakeNutrient } from "@norish/shared/lib/nutrition-macros";
import { nutritionBarSegments } from "@norish/shared-react/recipes";
import { EXTRA_NUTRIENT_UNITS, knownExtras } from "@norish/shared/contracts/nutrients";
import {
  ADULT_REFERENCE_INTAKE,
  percentOfReferenceIntake,
} from "@norish/shared/lib/nutrition-macros";

import { AnimatedNumber } from "./animated-number";
import NutritionPortionControl from "./nutrition-portion-control";
import { SectionFrame } from "./section-frame";

type NutritionRecipeLike = {
  calories: number | null;
  fat: number | string | null;
  carbs: number | string | null;
  protein: number | string | null;
  /** The other nutrients per serving, only those known. */
  nutritionExtras?: ExtraNutrients | null;
  /** For a worked-out extra, the share of the counted lines' weight whose food knew it. */
  extrasCoverage?: Partial<Record<ExtraNutrient, number>>;
};

const MACRO_COLORS: Record<MacroKey, string> = {
  fat: "bg-nutrition-fat",
  carbs: "bg-nutrition-carbs",
  protein: "bg-nutrition-protein",
};

/** The part of a macro a label lists beneath it: saturates under fat, sugars under carbs. */
const PART_OF: Partial<Record<MacroKey, "saturatedFat" | "sugars">> = {
  fat: "saturatedFat",
  carbs: "sugars",
};

/** The nutrients listed after the macros, in this order. */
const MORE_NUTRIENTS = ["fiber", "sodium"] as const satisfies ExtraNutrient[];

/** Each reference intake's unit, for "of 2,000 kcal". */
const INTAKE_UNITS: Record<ReferenceIntakeNutrient, string> = {
  calories: "kcal",
  fat: "g",
  carbs: "g",
  protein: "g",
  ...EXTRA_NUTRIENT_UNITS,
};

export function getNutritionData(recipe: NutritionRecipeLike, portions: number) {
  const parsedFat = typeof recipe.fat === "string" ? parseFloat(recipe.fat) : recipe.fat;
  const parsedCarbs = typeof recipe.carbs === "string" ? parseFloat(recipe.carbs) : recipe.carbs;
  const parsedProtein =
    typeof recipe.protein === "string" ? parseFloat(recipe.protein) : recipe.protein;

  const extras = knownExtras(recipe.nutritionExtras);

  return {
    hasData:
      recipe.calories != null || parsedFat != null || parsedCarbs != null || parsedProtein != null,
    values: {
      calories: recipe.calories != null ? recipe.calories * portions : null,
      fat: parsedFat != null ? parsedFat * portions : null,
      carbs: parsedCarbs != null ? parsedCarbs * portions : null,
      protein: parsedProtein != null ? parsedProtein * portions : null,
    },
    extras: Object.fromEntries(
      Object.entries(extras).map(([key, value]) => [key, value * portions])
    ) as ExtraNutrients,
  };
}

/** The asterisk after a value that may be higher, explained beneath the values. */
function Star({ testId }: { testId?: string }) {
  return (
    <span aria-hidden className="text-muted" data-testid={testId}>
      *
    </span>
  );
}

/** Grams to a tenth, as labels give them; milligrams and micrograms whole. */
function roundedAmount(nutrient: ExtraNutrient, value: number) {
  return EXTRA_NUTRIENT_UNITS[nutrient] === "g" ? Math.round(value * 10) / 10 : Math.round(value);
}

/** An amount's share of an adult's reference intake: "12% of 2,000 kcal". */
function IntakePercent({
  nutrient,
  amount,
}: {
  nutrient: ReferenceIntakeNutrient;
  amount: number;
}) {
  const t = useTranslations("recipes.nutrition");
  const format = useFormatter();

  return (
    <span
      className="text-muted ml-2 text-sm tabular-nums"
      data-testid={`nutrition-${nutrient}-percent`}
    >
      {t("percentOfReference", {
        percent: percentOfReferenceIntake(nutrient, amount),
        amount: `${format.number(ADULT_REFERENCE_INTAKE[nutrient])} ${INTAKE_UNITS[nutrient]}`,
      })}
    </span>
  );
}

/** One row of the details: its name, then what it holds. */
function DetailRow({
  label,
  children,
  sub = false,
  testId,
}: {
  label: string;
  children: ReactNode;
  sub?: boolean;
  testId?: string;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 py-0.5 text-sm ${sub ? "text-muted pl-4" : ""}`}
      data-testid={testId}
    >
      <dt className="min-w-0 truncate">{label}</dt>
      <dd className="flex shrink-0 items-baseline">{children}</dd>
    </div>
  );
}

/**
 * The calories large, one bar split by each macro's calories with its grams under it, and the
 * rest behind Details; `marked` stars a worked-out total that left lines out, `badge` sits
 * beside the calories and `details` ends the open Details.
 */
export function NutritionBody({
  recipe,
  portions,
  marked = false,
  badge,
  details,
}: {
  recipe: NutritionRecipeLike;
  portions: number;
  marked?: boolean;
  badge?: ReactNode;
  details?: ReactNode;
}) {
  const t = useTranslations("recipes.nutrition");
  const format = useFormatter();
  const [detailsOpen, setDetailsOpen] = useState(false);
  // The bar reads the stored macros, so the portion control moves the grams and not the split.
  const segments = nutritionBarSegments(recipe);
  const { values, extras } = getNutritionData(recipe, portions);
  // A worked-out extra that not every counted line knew may be higher than it says.
  const partial = (key: ExtraNutrient) => (recipe.extrasCoverage?.[key] ?? 1) < 1;
  // A value that may be higher and rounds to nothing says nothing, so it has no row.
  const hasValue = (key: ExtraNutrient) => {
    const value = extras[key];

    return value !== undefined && !(partial(key) && roundedAmount(key, value) === 0);
  };
  const more = MORE_NUTRIENTS.filter(hasValue);
  const parts = segments.flatMap((segment) => PART_OF[segment.key] ?? []).filter(hasValue);
  // The card explains the asterisk when lines were left out; otherwise it is said here.
  const starNote = !marked && [...parts, ...more].some(partial);

  if (segments.length === 0 && values.calories == null) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        {values.calories != null ? (
          <span className="flex items-baseline gap-1.5">
            <span className="flex items-start text-5xl leading-none font-semibold tracking-tight">
              <AnimatedNumber value={String(Math.round(values.calories))} />
              {marked ? (
                <span className="text-2xl">
                  <Star testId="nutrition-calories-mark" />
                </span>
              ) : null}
            </span>
            <span className="text-muted text-base font-medium">kcal</span>
          </span>
        ) : (
          <span />
        )}
        {badge}
      </div>

      {segments.length > 0 && (
        <div
          aria-label={t("barLabel", {
            shares: format.list(
              segments.map((segment) => `${t(segment.key)} ${segment.percent}%`),
              { type: "conjunction" }
            ),
          })}
          className="flex gap-1"
          role="img"
        >
          {segments.map((segment) => (
            // A narrow segment widens to fit its label, so its grams never overlap the next.
            <div
              key={segment.key}
              className="flex min-w-fit flex-col gap-2"
              data-testid={`nutrition-bar-${segment.key}`}
              style={{ flex: `${segment.percent} 1 0%` }}
            >
              <span className={`block h-2 rounded-full ${MACRO_COLORS[segment.key]}`} />
              <span aria-hidden className="flex items-baseline gap-1.5 pr-3 text-sm">
                <span className="text-muted">{t(segment.key)}</span>
                <span className="font-semibold">
                  <AnimatedNumber value={String(Math.round(values[segment.key] ?? 0))} /> g
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {portions !== 1 && (
        <p className="text-muted text-xs">{t("showingPortions", { count: portions })}</p>
      )}

      <div className="border-border border-t">
        <button
          aria-expanded={detailsOpen}
          className="hover:text-foreground flex min-h-11 w-full items-center justify-between text-sm font-medium transition-colors"
          data-testid="nutrition-details-toggle"
          type="button"
          onClick={() => setDetailsOpen((wasOpen) => !wasOpen)}
        >
          <span>{t("details")}</span>
          <ChevronDownIcon
            aria-hidden
            className={`text-muted size-4 shrink-0 motion-safe:transition-transform ${detailsOpen ? "rotate-180" : ""}`}
          />
        </button>
        {detailsOpen ? (
          <div className="flex flex-col gap-4 pb-1" data-testid="nutrition-details">
            <dl>
              {values.calories != null && (
                <DetailRow label={t("calories")}>
                  <IntakePercent amount={values.calories} nutrient="calories" />
                </DetailRow>
              )}
              {segments.map((segment) => {
                const part = PART_OF[segment.key];
                const partValue = part && hasValue(part) ? extras[part] : undefined;

                return (
                  <div key={segment.key}>
                    <DetailRow label={t(segment.key)}>
                      <IntakePercent amount={values[segment.key] ?? 0} nutrient={segment.key} />
                    </DetailRow>
                    {part !== undefined && partValue !== undefined ? (
                      <DetailRow sub label={t(part)} testId={`nutrition-${part}`}>
                        <NutrientValue nutrient={part} partial={partial(part)} value={partValue} />
                      </DetailRow>
                    ) : null}
                  </div>
                );
              })}
              {more.map((key) => (
                <DetailRow key={key} label={t(key)} testId={`nutrition-${key}`}>
                  <NutrientValue nutrient={key} partial={partial(key)} value={extras[key]!} />
                </DetailRow>
              ))}
            </dl>
            {starNote ? (
              <p className="text-muted text-xs" data-testid="nutrition-star-note">
                * {t("starredMayBeHigher")}
              </p>
            ) : null}
            <p className="text-muted text-xs" data-testid="nutrition-intake-note">
              {t("referenceIntake", { calories: ADULT_REFERENCE_INTAKE.calories })}
            </p>
            {details}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** One of the other nutrients in its own unit, starred where it may be higher. */
function NutrientValue({
  nutrient,
  value,
  partial,
}: {
  nutrient: ExtraNutrient & ReferenceIntakeNutrient;
  value: number;
  partial: boolean;
}) {
  return (
    <>
      <AnimatedNumber value={String(roundedAmount(nutrient, value))} />
      {partial ? <Star testId="nutrition-partial" /> : null}
      <span className="ml-1">{EXTRA_NUTRIENT_UNITS[nutrient]}</span>
      <IntakePercent amount={value} nutrient={nutrient} />
    </>
  );
}

/** The Nutrition section's frame: its heading and portion control over whatever it shows. */
export function NutritionFrame({
  portions,
  onPortionsChange,
  children,
}: {
  /** Absent while there is nothing to scale. */
  portions?: number;
  onPortionsChange: (portions: number) => void;
  children: ReactNode;
}) {
  const t = useTranslations("recipes.nutrition");

  return (
    <SectionFrame
      action={
        portions !== undefined ? (
          <NutritionPortionControl portions={portions} onChange={onPortionsChange} />
        ) : null
      }
      testId="nutrition-card"
      title={t("title")}
    >
      {children}
    </SectionFrame>
  );
}

export function ReadonlyNutritionCard({ recipe }: { recipe: NutritionRecipeLike }) {
  const [portions, setPortions] = useState(1);

  if (!getNutritionData(recipe, portions).hasData) {
    return null;
  }

  return (
    <NutritionFrame portions={portions} onPortionsChange={setPortions}>
      <NutritionBody portions={portions} recipe={recipe} />
    </NutritionFrame>
  );
}
