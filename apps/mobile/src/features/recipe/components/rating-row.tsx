import React from "react";
import { View } from "react-native";
import { StarRating } from "@/components/star-rating";
import { useIntl } from "react-intl";

import {
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";

/** The stars under the title; the star that is already yours clears it. */
export function RatingRow() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const { userRating, averageRating } = useRatingQuery(recipe.id);
  const { rateRecipe } = useRatingsMutation();

  return (
    <View testID="recipe-rating">
      <StarRating
        fallback={averageRating}
        labelFor={(count) => intl.formatMessage({ id: "recipes.detail.rateStars" }, { count })}
        testID="recipe-rate"
        value={userRating}
        onChange={(next) => rateRecipe(recipe.id, next)}
      />
    </View>
  );
}
