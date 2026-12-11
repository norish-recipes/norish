"use client";

import { SectionFrame } from "@/features/recipes/components/read-only/section-frame";
import { useFormatter, useTranslations } from "next-intl";

import {
  ratingSummary,
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";
import StarRating from "@norish/ui/star-rating";

/** The reader's own stars, with the average and count beside them, as Info's last card. */
export default function RatingCard() {
  const recipe = useLoadedPageRecipe();
  const { userRating, averageRating, ratingCount, isLoading } = useRatingQuery(recipe.id);
  const { rateRecipe, isRating } = useRatingsMutation();
  const t = useTranslations("recipes.detail");
  const format = useFormatter();
  const summary = ratingSummary({ averageRating, ratingCount }, (value, options) =>
    format.number(value, options)
  );

  return (
    <SectionFrame testId="rating-card" title={t("rating")}>
      <div
        aria-label={t("rating")}
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1"
        data-testid="recipe-rating"
        role="group"
      >
        <StarRating
          allowClear={userRating !== null}
          isLoading={isRating || isLoading}
          value={userRating}
          onChange={(rating) => rateRecipe(recipe.id, rating)}
        />
        {summary && (
          <span className="text-muted text-sm" data-slot="rating-summary">
            {t.rich("ratingSummary", {
              ...summary,
              b: (chunks) => <b className="text-foreground font-semibold">{chunks}</b>,
            })}
          </span>
        )}
      </div>
    </SectionFrame>
  );
}
