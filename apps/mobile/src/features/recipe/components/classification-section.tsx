import React from "react";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { infoTags, useLoadedPageRecipe } from "@norish/shared-react/recipes";

import { FieldsCard, fieldsRow } from "./fields-card";

/** Categories and Cuisines side by side, then every tag. */
export function ClassificationSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const categoryLabel = useCategoryLabel();
  const field = (name: RecipeField, label: string, value: () => string) =>
    fields.includes(name) && { label: intl.formatMessage({ id: label }), value: value() };

  return (
    <FieldsCard testID="recipe-classification">
      {fieldsRow([
        field("categories", "recipes.editor.categories", () =>
          recipe.categories.map(categoryLabel).join(", ")
        ),
        // A canonical identifier: shown verbatim in every locale.
        field("cuisines", "recipes.provenance.cuisines", () =>
          recipe.cuisines.map((cuisine) => cuisine.name).join(", ")
        ),
      ])}
      {fieldsRow([field("tags", "recipes.form.tags", () => infoTags(recipe).join(", "))])}
    </FieldsCard>
  );
}
