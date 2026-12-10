"use client";

import type { ReactNode } from "react";
import { Fragment } from "react";
import OriginFlag from "@/components/recipes/origin-flag";
import SmartMarkdownRenderer from "@/components/shared/smart-markdown-renderer";
import { useCategoryLabel } from "@/lib/category-display";
import { ClockIcon, FireIcon, TagIcon, UserGroupIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import type { RecipeCategory } from "@norish/shared/contracts";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { recipeTimes } from "@norish/shared-react/recipes";
import {
  formatMinutesHM,
  isAllergenTag,
  NO_ALLERGIES,
  sortTagsWithAllergyPriority,
  tagsBesideCategories,
} from "@norish/shared/lib/helpers";

import { ClampedText } from "./clamped-text";
import RecipeTimes from "./recipe-times";

type RecipeTagLike = { name: string };

type RecipeHeaderRecipeLike = {
  name: string;
  description: string | null;
  categories: RecipeCategory[];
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
  /** Beside the title on the desktop. */
  actions?: ReactNode;
  /** The reader's rating row, under the title. */
  rating?: ReactNode;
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

/** Categories and tags as one quiet line; allergen tags lead it, filled, so they still read as
 * a warning. */
function TagLine({
  categories,
  tags,
  allergies,
  allergySet,
}: {
  categories: RecipeCategory[];
  tags: RecipeTagLike[];
  allergies: string[];
  allergySet: ReadonlySet<string>;
}) {
  const tForm = useTranslations("recipes.form");
  const categoryLabel = useCategoryLabel();

  const sorted = sortTagsWithAllergyPriority(tags, allergies);
  const allergens = sorted.filter((tag) => isAllergenTag(tag.name, allergySet));
  const plain = [
    ...categories.map(categoryLabel),
    ...tagsBesideCategories(
      sorted.filter((tag) => !isAllergenTag(tag.name, allergySet)).map((tag) => tag.name),
      categories
    ),
  ];

  if (allergens.length === 0 && plain.length === 0) return null;

  // Inline flow, so the icon wraps with the list instead of standing on a line of its own.
  return (
    <p className="text-muted text-xs leading-relaxed">
      <TagIcon aria-hidden className="me-1.5 inline size-3.5 -translate-y-px" />
      <span className="sr-only">{tForm("tags")}</span>

      {allergens.map((tag) => (
        <span
          key={tag.name}
          className="bg-warning text-warning-foreground me-1.5 rounded-full px-2 py-0.5 font-medium"
        >
          {tag.name}
        </span>
      ))}

      {plain.join(", ")}
    </p>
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
 * recipe sits in the Source card instead. */
export default function RecipeHeader({
  recipe,
  kind,
  actions,
  rating,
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
      <div className="flex items-start gap-4">
        <h1
          className={`min-w-0 flex-1 leading-tight font-bold text-balance ${desktop ? "text-4xl" : "text-3xl"}`}
        >
          <OriginFlag className="me-2" originCountry={recipe.originCountry} />
          {recipe.name}
        </h1>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>

      {rating}

      {recipe.description && <RecipeDescription desktop={desktop} text={recipe.description} />}

      <GlanceBar entries={entries} />

      <RecipeTimes parts={parts} />

      <TagLine
        allergies={allergies}
        allergySet={allergySet}
        categories={recipe.categories}
        tags={recipe.tags}
      />
    </header>
  );
}
