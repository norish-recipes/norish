import React from "react";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { infoTags, useLoadedPageRecipe } from "@norish/shared-react/recipes";

import { FieldsCard, fieldsRow, shownField } from "./fields-card";

/** Categories and Cuisines side by side, then every tag. */
export function ClassificationSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const categoryLabel = useCategoryLabel();

  return (
    <FieldsCard testID="recipe-classification">
      {fieldsRow([
        shownField(
          fields,
          "categories",
          intl.formatMessage({ id: "recipes.editor.categories" }),
          recipe.categories.map(categoryLabel).join(", ")
        ),
        // A canonical identifier: shown verbatim in every locale.
        shownField(
          fields,
          "cuisines",
          intl.formatMessage({ id: "recipes.provenance.cuisines" }),
          recipe.cuisines.map((cuisine) => cuisine.name).join(", ")
        ),
      ])}
      {fieldsRow([
        shownField(
          fields,
          "tags",
          intl.formatMessage({ id: "recipes.form.tags" }),
          infoTags(recipe).join(", ")
        ),
      ])}
    </FieldsCard>
  );
}
