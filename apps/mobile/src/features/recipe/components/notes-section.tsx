import React from "react";
import { Text, View } from "react-native";
import { StarRating } from "@/components/star-rating";
import { plainText } from "@/lib/plain-text";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import {
  ratingSummary,
  useLoadedPageRecipe,
  useRatingQuery,
  useRatingsMutation,
} from "@norish/shared-react/recipes";

import { FieldsCard } from "./fields-card";
import { SectionCard } from "./section-card";

/** The reader's own stars at the start, the average and count at the end; the star that is
 * already yours clears it. */
function RatingRow({ recipeId }: { recipeId: string }) {
  const intl = useIntl();
  const { userRating, averageRating, ratingCount } = useRatingQuery(recipeId);
  const { rateRecipe } = useRatingsMutation();
  const summary = ratingSummary({ averageRating, ratingCount }, (value, options) =>
    intl.formatNumber(value, options)
  );

  return (
    <View
      accessibilityLabel={intl.formatMessage({ id: "recipes.detail.rating" })}
      className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3"
      testID="recipe-rating"
    >
      <StarRating
        labelFor={(count) => intl.formatMessage({ id: "recipes.detail.rateStars" }, { count })}
        testID="recipe-rate"
        value={userRating}
        onChange={(next) => rateRecipe(recipeId, next)}
      />
      {summary ? (
        <Text className="text-muted ml-auto text-sm" testID="recipe-rating-summary">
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
  );
}

/** Notes with the rating under them; without notes the rating is its own card. */
export function NotesSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const rating = fields.includes("rating") ? <RatingRow recipeId={recipe.id} /> : null;

  if (!fields.includes("notes"))
    return <FieldsCard testID="recipe-rating-card">{rating}</FieldsCard>;

  return (
    <SectionCard testID="recipe-notes" title={intl.formatMessage({ id: "recipes.detail.notes" })}>
      <Text className="text-foreground text-base leading-6">{plainText(recipe.notes ?? "")}</Text>
      {rating ? <View className="border-separator mt-3 -mb-3 border-t">{rating}</View> : null}
    </SectionCard>
  );
}
