import React from "react";

import type { RecipeSection as RecipeSectionName } from "@norish/shared-react/recipes";

import { CookbooksSection } from "./cookbooks-section";
import { IngredientsSection } from "./ingredients-section";
import { NotesSection } from "./notes-section";
import { NutritionSection } from "./nutrition-section";
import { ProvenanceSection } from "./provenance-section";
import { RatingSection } from "./rating-section";
import { SourceSection } from "./source-section";
import { StepsSection } from "./steps-section";

/** The one mapping from a Recipe Section name to its section. A section with nothing to show
 * renders null. */
export function RecipeSection({ name }: { name: RecipeSectionName }) {
  switch (name) {
    case "ingredients":
      return <IngredientsSection />;
    case "steps":
      return <StepsSection />;
    case "notes":
      return <NotesSection />;
    case "cookbooks":
      return <CookbooksSection />;
    case "nutrition":
      return <NutritionSection />;
    case "provenance":
      return <ProvenanceSection />;
    case "source":
      return <SourceSection />;
    case "rating":
      return <RatingSection />;
  }
}
