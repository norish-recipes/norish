"use client";

import { useCategoryLabel } from "@/lib/category-display";
import { useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import type { RecipeCategory } from "@norish/shared/contracts";
import { classificationValues } from "@norish/shared-react/recipes";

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
  const { categories, cuisines, tags } = classificationValues(fields, recipe, useCategoryLabel());

  return (
    <FieldsCard testId="classification-card">
      <Fields
        fields={[
          { label: tEditor("categories"), value: categories },
          { label: tProvenance("cuisines"), value: cuisines },
        ]}
      />
      <Fields fields={[{ label: tForm("tags"), value: tags }]} />
    </FieldsCard>
  );
}
