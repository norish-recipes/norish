import React from "react";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { classificationValues, useLoadedPageRecipe } from "@norish/shared-react/recipes";

import { FieldsCard, fieldsRow } from "./fields-card";

/** Categories and Cuisines side by side, then every tag. */
export function ClassificationSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const { categories, cuisines, tags } = classificationValues(fields, recipe, useCategoryLabel());

  return (
    <FieldsCard testID="recipe-classification">
      {fieldsRow([
        { label: intl.formatMessage({ id: "recipes.editor.categories" }), value: categories },
        { label: intl.formatMessage({ id: "recipes.provenance.cuisines" }), value: cuisines },
      ])}
      {fieldsRow([{ label: intl.formatMessage({ id: "recipes.form.tags" }), value: tags }])}
    </FieldsCard>
  );
}
