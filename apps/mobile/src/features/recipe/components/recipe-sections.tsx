import React from "react";

import type { RecipeSection as RecipeSectionName } from "@norish/shared/contracts/zod/device-preferences";
import { useRights } from "@norish/shared-react/reader";
import { useLoadedPageRecipe } from "@norish/shared-react/recipes";

import { CookbooksSection } from "./cookbooks-section";
import { IngredientsSection } from "./ingredients-section";
import { NotesSection } from "./notes-section";
import { NutritionSection } from "./nutrition-section";
import { ProvenanceSection } from "./provenance-section";
import { RatingSection } from "./rating-section";
import { SourceSection } from "./source-section";
import { StepsSection } from "./steps-section";

/** The one mapping from a Recipe Section name to its section. A section with nothing to show
 * renders null; rating and cookbooks are the reader's to use, so they check the right. */
export function RecipeSection({ name }: { name: RecipeSectionName }) {
  switch (name) {
    case "ingredients":
      return <IngredientsSection />;
    case "steps":
      return <StepsSection />;
    case "notes":
      return <NotesSection />;
    case "rating":
      return <UsableRating />;
    case "cookbooks":
      return <UsableCookbooks />;
    case "nutrition":
      return <NutritionSection />;
    case "provenance":
      return <ProvenanceSection />;
    case "source":
      return <SourceSection />;
  }
}

function UsableRating() {
  const { canUse } = useRights().of(useLoadedPageRecipe());

  return canUse ? <RatingSection /> : null;
}

function UsableCookbooks() {
  const { canUse } = useRights().of(useLoadedPageRecipe());

  return canUse ? <CookbooksSection /> : null;
}
