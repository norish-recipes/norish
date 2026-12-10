"use client";

import type { ReactNode } from "react";
import { RatingRow } from "@/features/recipes/components/read-only/rating-row";
import RecipeHeader from "@/features/recipes/components/read-only/recipe-header";
import { useFormatter, useTranslations } from "next-intl";

import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import {
  useActiveAllergies,
  useHiddenItemVisibility,
  useRights,
} from "@norish/shared-react/reader";
import {
  ratingSummary,
  useLoadedPageRecipe,
  usePageServings,
  useRatingQuery,
  useRatingsMutation,
  useWorkedOutNutrition,
} from "@norish/shared-react/recipes";
import StarRating from "@norish/ui/star-rating";

/** The page's header, apart from the page, so a change of servings renders only it. */
export default function PageRecipeHeader({
  kind,
  showCalories,
  actions,
}: {
  kind: DeviceKind;
  showCalories: boolean;
  actions?: ReactNode;
}) {
  const recipe = useLoadedPageRecipe();
  const servings = usePageServings();
  const { allergies, allergySet } = useActiveAllergies();
  const { nutrition: workedOut } = useWorkedOutNutrition(recipe);

  return (
    <RecipeHeader
      actions={actions}
      allergies={allergies}
      allergySet={allergySet}
      kind={kind}
      rating={<PageRating kind={kind} />}
      recipe={{
        ...recipe,
        servings,
        // A total worked out from the lines is restated too, as the card shows it.
        calories: recipe.calories ?? workedOut?.perServing?.calories ?? null,
      }}
      showCalories={showCalories}
    />
  );
}

/** The reader's own rating, or nothing where they may not rate or hid ratings. */
function PageRating({ kind }: { kind: DeviceKind }) {
  const recipe = useLoadedPageRecipe();
  const { canUse } = useRights().of(recipe);
  const { showRatings } = useHiddenItemVisibility();

  return canUse && showRatings ? <RatingStars kind={kind} recipeId={recipe.id} /> : null;
}

function RatingStars({ kind, recipeId }: { kind: DeviceKind; recipeId: string }) {
  const { userRating, averageRating, ratingCount, isLoading } = useRatingQuery(recipeId);
  const { rateRecipe, isRating } = useRatingsMutation();
  const t = useTranslations("recipes.detail");
  const format = useFormatter();
  const summary = ratingSummary({ averageRating, ratingCount }, (value, options) =>
    format.number(value, options)
  );

  return (
    <RatingRow aria-label={t("rating")} data-testid="recipe-rating" kind={kind} role="group">
      <StarRating
        allowClear={userRating !== null}
        isLoading={isRating || isLoading}
        value={userRating}
        onChange={(rating) => rateRecipe(recipeId, rating)}
      />
      {summary && (
        <span className="text-muted text-sm" data-slot="rating-summary">
          {t.rich("ratingSummary", {
            ...summary,
            b: (chunks) => <b className="text-foreground font-semibold">{chunks}</b>,
          })}
        </span>
      )}
    </RatingRow>
  );
}
