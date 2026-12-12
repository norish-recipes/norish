"use client";

import { useCategoryLabel } from "@/lib/category-display";
import { useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import type { RecipeCategory } from "@norish/shared/contracts";
import { tagsBesideCategories } from "@norish/shared/lib/helpers";

import { Fields, FieldsCard } from "./fields-card";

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
  const tags = tagsBesideCategories(
    recipe.tags.map((tag) => tag.name),
    recipe.categories
  );

  return (
    <FieldsCard testId="classification-card">
      <Fields
        fields={[
          fields.includes("categories") && {
            label: tEditor("categories"),
            value: recipe.categories.map(categoryLabel).join(", "),
          },
          // A canonical identifier: shown verbatim in every locale.
          fields.includes("cuisines") && {
            label: tProvenance("cuisines"),
            value: (recipe.cuisines ?? []).map((cuisine) => cuisine.name).join(", "),
          },
        ]}
      />
      <Fields
        fields={[fields.includes("tags") && { label: tForm("tags"), value: tags.join(", ") }]}
      />
    </FieldsCard>
  );
}
