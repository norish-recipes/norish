import React from "react";
import { StarRating } from "@/components/star-rating";
import { useIntl } from "react-intl";

import {
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";

import { SectionCard } from "./section-card";

/** Rating as one row: its title and five stars; the star that is already yours clears it. */
export function RatingSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const { userRating, averageRating } = useRatingQuery(recipe.id);
  const { rateRecipe } = useRatingsMutation();

  return (
    <SectionCard
      right={
        <StarRating
          fallback={averageRating}
          labelFor={(count) => intl.formatMessage({ id: "recipes.detail.rateStars" }, { count })}
          testID="recipe-rate"
          value={userRating}
          onChange={(next) => rateRecipe(recipe.id, next)}
        />
      }
      testID="recipe-rating"
      title={intl.formatMessage({ id: "recipes.arrange.sections.rating" })}
    />
  );
}
