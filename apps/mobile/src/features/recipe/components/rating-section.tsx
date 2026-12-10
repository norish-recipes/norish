import React from "react";
import { Text, View } from "react-native";
import { StarRating } from "@/components/star-rating";
import { useIntl } from "react-intl";

import {
  ratingSummary,
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";

import { SectionCard } from "./section-card";

/** Info's last card: the reader's own stars, with the average and count beside them; the star
 * that is already yours clears it. */
export function RatingSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const { userRating, averageRating, ratingCount } = useRatingQuery(recipe.id);
  const { rateRecipe } = useRatingsMutation();
  const summary = ratingSummary({ averageRating, ratingCount }, (value, options) =>
    intl.formatNumber(value, options)
  );

  return (
    <SectionCard testID="recipe-rating" title={intl.formatMessage({ id: "recipes.detail.rating" })}>
      <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
        <StarRating
          labelFor={(count) => intl.formatMessage({ id: "recipes.detail.rateStars" }, { count })}
          testID="recipe-rate"
          value={userRating}
          onChange={(next) => rateRecipe(recipe.id, next)}
        />
        {summary ? (
          <Text className="text-muted text-sm" testID="recipe-rating-summary">
            {intl.formatMessage(
              { id: "recipes.detail.ratingSummary" },
              {
                ...summary,
                b: (chunks) => <Text className="text-foreground font-semibold">{chunks}</Text>,
              }
            )}
          </Text>
        ) : null}
      </View>
    </SectionCard>
  );
}
