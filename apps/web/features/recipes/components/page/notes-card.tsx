"use client";

import { NotesTextCard } from "@/features/recipes/components/read-only/section-cards";
import { SectionFrame } from "@/features/recipes/components/read-only/section-frame";
import { useFormatter, useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import {
  ratingSummary,
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";
import StarRating from "@norish/ui/star-rating";

/** The reader's own stars at the start, the average and count at the end. */
function RatingRow({ recipeId }: { recipeId: string }) {
  const { userRating, averageRating, ratingCount, isLoading } = useRatingQuery(recipeId);
  const { rateRecipe, isRating } = useRatingsMutation();
  const t = useTranslations("recipes.detail");
  const format = useFormatter();
  const summary = ratingSummary({ averageRating, ratingCount }, (value, options) =>
    format.number(value, options)
  );

  return (
    <div
      aria-label={t("rating")}
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
      data-testid="recipe-rating"
      role="group"
    >
      <StarRating
        allowClear={userRating !== null}
        isLoading={isRating || isLoading}
        value={userRating}
        onChange={(rating) => rateRecipe(recipeId, rating)}
      />
      {summary && (
        <span className="text-muted ms-auto text-sm" data-slot="rating-summary">
          {t.rich("ratingSummary", {
            ...summary,
            b: (chunks) => <b className="text-foreground font-semibold">{chunks}</b>,
          })}
        </span>
      )}
    </div>
  );
}

/** Notes with the rating under them; without notes the rating is its own card. */
export default function NotesCard({ fields }: { fields: readonly RecipeField[] }) {
  const recipe = useLoadedPageRecipe();
  const rating = fields.includes("rating") ? <RatingRow recipeId={recipe.id} /> : null;

  if (!fields.includes("notes")) return <SectionFrame testId="rating-card">{rating}</SectionFrame>;

  return <NotesTextCard notes={recipe.notes ?? ""}>{rating}</NotesTextCard>;
}
