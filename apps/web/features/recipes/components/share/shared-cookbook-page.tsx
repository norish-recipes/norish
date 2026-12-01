"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import CookbookCover from "@/components/cookbooks/cookbook-cover";
import { CardFact } from "@/components/recipes/card-facts";
import { AuthLanguageSelector } from "@/components/shared/auth-language-selector";
import { EmptyState } from "@/components/shared/empty-state";
import { OpenInApp } from "@/components/shared/open-in-app";
import { ClockIcon, UserGroupIcon } from "@heroicons/react/20/solid";
import { BookOpenIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { PublicCookbookViewDTO } from "@norish/shared/contracts";
import { addBasePath } from "@norish/shared/lib/base-path";
import { formatMinutesHM } from "@norish/shared/lib/helpers";

/** A cookbook read through its Share Link: the banner cover, the title and the recipes in it now;
 * `actions` floats at the column's bottom end. */
export function SharedCookbookPage({
  token,
  cookbook,
  actions,
}: {
  token: string;
  cookbook: PublicCookbookViewDTO;
  actions?: ReactNode;
}) {
  const t = useTranslations("recipes.cookbooks");
  // CookbookCover prefixes the base path itself.
  const images = cookbook.recipes.flatMap((recipe) => (recipe.image ? [recipe.image] : []));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-4 pb-10 md:px-6 md:pt-6">
      <div className="bg-surface-secondary h-48 overflow-hidden rounded-2xl shadow-md md:h-72">
        <CookbookCover image={cookbook.image} images={images} title={cookbook.title} />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-foreground text-2xl leading-8 font-semibold break-words">
            {cookbook.title}
          </h1>
          <p className="text-muted mt-1 text-sm">
            {t("recipeCount", { count: cookbook.recipes.length })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <OpenInApp />
          <AuthLanguageSelector />
        </div>
      </div>

      {cookbook.recipes.length === 0 ? (
        <EmptyState icon={BookOpenIcon} title={t("empty")} variant="page" />
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {cookbook.recipes.map((recipe) => (
            <li key={recipe.id}>
              <SharedCookbookRecipeCard recipe={recipe} token={token} />
            </li>
          ))}
        </ul>
      )}
      {actions}
    </div>
  );
}

function SharedCookbookRecipeCard({
  token,
  recipe,
}: {
  token: string;
  recipe: PublicCookbookViewDTO["recipes"][number];
}) {
  const t = useTranslations("recipes.card");
  const time = formatMinutesHM(recipe.totalMinutes ?? undefined);

  return (
    <Link
      className="group block h-full no-underline"
      data-testid="shared-cookbook-recipe"
      href={`/share/${token}/recipes/${recipe.id}`}
    >
      <Card className="bg-surface h-full gap-0 overflow-hidden rounded-2xl p-0 shadow-md">
        <div className="bg-surface-secondary aspect-[4/3] overflow-hidden">
          {recipe.image ? (
            <img
              alt={recipe.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
              src={addBasePath(recipe.image)}
            />
          ) : (
            <div className="text-muted flex h-full w-full items-center justify-center">
              <PhotoIcon aria-label={t("noImage")} className="h-12 w-12 opacity-70" />
            </div>
          )}
        </div>
        <Card.Content className="gap-2 p-3">
          <p className="text-foreground line-clamp-2 text-base font-semibold">{recipe.name}</p>
          <div className="flex flex-wrap gap-1.5">
            {time ? <CardFact icon={ClockIcon}>{time}</CardFact> : null}
            <CardFact icon={UserGroupIcon}>{recipe.servings}</CardFact>
          </div>
        </Card.Content>
      </Card>
    </Link>
  );
}
