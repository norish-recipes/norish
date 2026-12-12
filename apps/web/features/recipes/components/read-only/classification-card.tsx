"use client";

import { useCategoryLabel } from "@/lib/category-display";
import { useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import type { RecipeCategory } from "@norish/shared/contracts";
import { infoTags } from "@norish/shared-react/recipes";

import { Fields, FieldsCard, shownField } from "./fields-card";

type ClassifiedRecipe = {
  categories: RecipeCategory[];
  tags: { name: string }[];
  cuisines?: { name: string }[];
};

/** Categories and Cuisines side by side, then every tag, for the page and a share link. */
export default function ClassificationCard({
  recipe,
  fields,
}: {
  recipe: ClassifiedRecipe;
  fields: readonly RecipeField[];
}) {
  const tEditor = useTranslations("recipes.editor");
  const tForm = useTranslations("recipes.form");
  const tProvenance = useTranslations("recipes.provenance");
  const categoryLabel = useCategoryLabel();

  return (
    <FieldsCard testId="classification-card">
      <Fields
        fields={[
          shownField(
            fields,
            "categories",
            tEditor("categories"),
            recipe.categories.map(categoryLabel).join(", ")
          ),
          // A canonical identifier: shown verbatim in every locale.
          shownField(
            fields,
            "cuisines",
            tProvenance("cuisines"),
            (recipe.cuisines ?? []).map((cuisine) => cuisine.name).join(", ")
          ),
        ]}
      />
      <Fields fields={[shownField(fields, "tags", tForm("tags"), infoTags(recipe).join(", "))]} />
    </FieldsCard>
  );
}
