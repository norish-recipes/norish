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
import { reconcileCookingTime } from "@norish/shared/lib/cooking-time";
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
  allergies?: string[];
  allergySet?: ReadonlySet<string>;
  /**
   * Calories are Nutrition Information, which is a Hidden Item — a reader who
   * has hidden it loses the entry here too, because a bar that restates a
   * hidden fact is exactly the bug a restating bar invites.
   */
  showCalories?: boolean;
};

type GlanceEntry = {
  key: string;
  icon: typeof ClockIcon;
  value: string;
  label: string;
};

/**
 * The Glance Bar: total time, servings and calories, so the whole answer to
 * "can I cook this tonight?" arrives before any scrolling. It restates facts
 * the sections below own and holds none of its own, so an entry the recipe
 * does not store is simply absent and a recipe storing none of the three
 * renders no bar at all.
 *
 * One filled bar floating on the page background, not an outlined box: the
 * cards below already carry the page's edges, and a second kind of edge
 * around three numbers reads as a form field. Each entry is its icon and its
 * value on one line — the icon does the naming the library's own cards let
 * it do — with the written label kept for anyone reading by ear.
 */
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

/**
 * What the recipe is filed under, as one quiet line rather than a paragraph of
 * chips: a dozen chips below the title compete with the title for the eye, and
 * none of them is what the reader came for.
 *
 * Allergen tags are the exception and keep their fill and their place at the
 * front, because a warning that reads like the rest of the list is not a
 * warning. Categories join the same line — they are another way the recipe is
 * filed, and the library and the calendar are where filing earns its space.
 */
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

  // Inline flow rather than a flex row: the icon leads the sentence and wraps
  // with it, instead of being stranded on a line of its own once the list is
  // longer than the screen.
  return (
    <p className="text-muted text-xs leading-relaxed">
      <TagIcon aria-hidden className="mr-1.5 inline size-3.5 -translate-y-px" />
      <span className="sr-only">{tForm("tags")}</span>

      {allergens.map((tag) => (
        <span
          key={tag.name}
          className="bg-warning text-warning-foreground mr-1.5 rounded-full px-2 py-0.5 font-medium"
        >
          {tag.name}
        </span>
      ))}

      {plain.join(", ")}
    </p>
  );
}

/** A long import can run to a dozen centred lines and push the ingredients off the screen, so a
 * description gets four lines and a way to ask for the rest. */
function RecipeDescription({ text, balanced }: { text: string; balanced: boolean }) {
  return (
    <ClampedText
      className={`text-muted text-base leading-relaxed ${balanced ? "text-balance" : ""}`}
      clampClass="line-clamp-4"
      toggleClassName="text-muted"
    >
      <SmartMarkdownRenderer text={text} />
    </ClampedText>
  );
}

/**
 * The recipe header on the page ground rather than in a card: what the dish is, what it is like,
 * and the Glance Bar, before the first section starts. Shared by the recipe and share pages.
 *
 * Who added the recipe is not here — it sits with where the recipe came from,
 * in the Source card, which is the same question asked twice.
 */
export default function RecipeHeader({
  recipe,
  kind,
  actions,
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
  const reconciled = reconcileCookingTime(times);
  const totalTime = reconciled ? formatMinutesHM(reconciled.totalMinutes) : undefined;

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
    <header className={`space-y-4 ${desktop ? "text-left" : "text-center"}`}>
      <div className="flex items-start gap-4">
        <h1
          className={`min-w-0 flex-1 leading-tight font-bold text-balance ${desktop ? "text-4xl" : "text-3xl"}`}
        >
          <OriginFlag className="mr-2" originCountry={recipe.originCountry} />
          {recipe.name}
        </h1>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>

      {recipe.description && <RecipeDescription balanced={!desktop} text={recipe.description} />}

      <GlanceBar entries={entries} />

      <RecipeTimes recipe={times} />

      <TagLine
        allergies={allergies}
        allergySet={allergySet}
        categories={recipe.categories}
        tags={recipe.tags}
      />
    </header>
  );
}
