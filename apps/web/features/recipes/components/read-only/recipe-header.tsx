"use client";

import { Fragment } from "react";
import OriginFlag from "@/components/recipes/origin-flag";
import SmartMarkdownRenderer from "@/components/shared/smart-markdown-renderer";
import { ClockIcon, FireIcon, UserGroupIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { recipeTimes } from "@norish/shared-react/recipes";
import {
  formatMinutesHM,
  isAllergenTag,
  NO_ALLERGIES,
  sortTagsWithAllergyPriority,
} from "@norish/shared/lib/helpers";

import { ClampedText } from "./clamped-text";
import RecipeTimes from "./recipe-times";

type RecipeTagLike = { name: string };

type RecipeHeaderRecipeLike = {
  name: string;
  description: string | null;
  tags: RecipeTagLike[];
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  totalMinutes: number | null;
  servings?: number | null;
  calories?: number | null;
  /** Alpha-2, so the flag and its label are resolved at render time. */
  originCountry?: string | null;
};

type RecipeHeaderProps = {
  recipe: RecipeHeaderRecipeLike;
  /** The phone centres it under the photo; the desktop sets it left, beside the photo. */
  kind: DeviceKind;
  allergies?: string[];
  allergySet?: ReadonlySet<string>;
  /** False when the reader hid Nutrition Information, so the bar does not restate it. */
  showCalories?: boolean;
};

type GlanceEntry = {
  key: string;
  icon: typeof ClockIcon;
  value: string;
  label: string;
};

/** The Glance Bar: total time, servings and calories the sections below own. A missing entry is
 * left out, and a recipe with none of the three draws no bar. */
function GlanceBar({ entries }: { entries: GlanceEntry[] }) {
  if (entries.length === 0) return null;

  return (
    <dl
      className="bg-surface flex items-center rounded-2xl px-2 py-3 shadow-sm"
      data-testid="glance-bar"
    >
      {entries.map((entry, index) => (
        <Fragment key={entry.key}>
          {index > 0 && <span aria-hidden className="bg-border h-4 w-px shrink-0" />}
          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2">
            <entry.icon aria-hidden className="text-muted size-4 shrink-0" />
            <dt className="sr-only">{entry.label}</dt>
            <dd className="text-foreground truncate text-sm font-semibold tabular-nums">
              {entry.value}
            </dd>
          </div>
        </Fragment>
      ))}
    </dl>
  );
}

/** The reader's allergies among the recipe's tags, as warning pills; the rest sit in Info. */
function AllergyPills({
  tags,
  allergies,
  allergySet,
  className,
}: {
  className: string;
  tags: RecipeTagLike[];
  allergies: string[];
  allergySet: ReadonlySet<string>;
}) {
  const tForm = useTranslations("recipes.form");
  const allergens = sortTagsWithAllergyPriority(tags, allergies).filter((tag) =>
    isAllergenTag(tag.name, allergySet)
  );

  if (allergens.length === 0) return null;

  return (
    <ul aria-label={tForm("tags")} className={`flex flex-wrap gap-1.5 ${className}`}>
      {allergens.map((tag) => (
        <li
          key={tag.name}
          className="bg-warning text-warning-foreground rounded-full px-2 py-0.5 text-xs font-medium"
        >
          {tag.name}
        </li>
      ))}
    </ul>
  );
}

/** The phone clamps a long description to four lines with a way to ask for the rest; the
 * desktop shows it whole. */
function RecipeDescription({ text, desktop }: { text: string; desktop: boolean }) {
  const className = "text-muted text-base leading-relaxed";

  if (desktop) {
    return (
      <div className={className}>
        <SmartMarkdownRenderer text={text} />
      </div>
    );
  }

  return (
    <ClampedText
      className={`${className} text-balance`}
      clampClass="line-clamp-4"
      toggleClassName="text-muted"
    >
      <SmartMarkdownRenderer text={text} />
    </ClampedText>
  );
}

/** The recipe header on the page ground, shared by the recipe and share pages. Who added the
 * recipe sits in Info instead. */
export default function RecipeHeader({
  recipe,
  kind,
  allergies = [],
  allergySet = NO_ALLERGIES,
  showCalories = true,
}: RecipeHeaderProps) {
  const desktop = kind === "desktop";
  const t = useTranslations("recipes.glanceBar");
  const tNutrition = useTranslations("recipes.nutrition");

  const entries: GlanceEntry[] = [];
  const times = {
    prepMinutes: recipe.prepMinutes ?? null,
    cookMinutes: recipe.cookMinutes ?? null,
    totalMinutes: recipe.totalMinutes,
  };
  const { totalMinutes, parts } = recipeTimes(times);
  const totalTime = totalMinutes != null ? formatMinutesHM(totalMinutes) : undefined;

  if (totalTime) {
    entries.push({
      key: "total-time",
      icon: ClockIcon,
      value: totalTime,
      label: t("totalTime"),
    });
  }

  if (recipe.servings) {
    entries.push({
      key: "servings",
      icon: UserGroupIcon,
      value: String(recipe.servings),
      label: t("servings", { count: recipe.servings }),
    });
  }

  if (showCalories && recipe.calories != null) {
    entries.push({
      key: "calories",
      icon: FireIcon,
      value: String(Math.round(recipe.calories)),
      label: tNutrition("calories"),
    });
  }

  return (
    <header className={`space-y-4 ${desktop ? "text-start" : "text-center"}`}>
      <h1 className={`leading-tight font-bold text-balance ${desktop ? "text-4xl" : "text-3xl"}`}>
        <OriginFlag className="me-2" originCountry={recipe.originCountry} />
        {recipe.name}
      </h1>

      {recipe.description && <RecipeDescription desktop={desktop} text={recipe.description} />}

      <AllergyPills
        allergies={allergies}
        allergySet={allergySet}
        className={desktop ? "justify-start" : "justify-center"}
        tags={recipe.tags}
      />

      <GlanceBar entries={entries} />

      <RecipeTimes parts={parts} />
    </header>
  );
}
