import React from "react";
import { Text, View } from "react-native";
import { StarRating } from "@/components/star-rating";
import { useIntl } from "react-intl";

import {
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";

/** The reader's own stars under the title, with the average and count beside them; the star that
 * is already yours clears it. */
export function RatingRow() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const { userRating, averageRating, ratingCount } = useRatingQuery(recipe.id);
  const { rateRecipe } = useRatingsMutation();

  return (
    <View
      className="flex-row flex-wrap items-center justify-center gap-x-2.5 gap-y-1"
      testID="recipe-rating"
    >
      <StarRating
        labelFor={(count) => intl.formatMessage({ id: "recipes.detail.rateStars" }, { count })}
        testID="recipe-rate"
        value={userRating}
        onChange={(next) => rateRecipe(recipe.id, next)}
      />
      {ratingCount > 0 && averageRating !== null ? (
        <Text className="text-muted text-sm" testID="recipe-rating-summary">
          {intl.formatMessage(
            { id: "recipes.detail.ratingSummary" },
            {
              average: intl.formatNumber(averageRating, { maximumFractionDigits: 1 }),
              count: ratingCount,
              b: (chunks) => <Text className="text-foreground font-semibold">{chunks}</Text>,
            }
          )}
        </Text>
      ) : null}
    </View>
  );
}
