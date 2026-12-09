import React from "react";

import type { RecipeSection } from "@norish/shared/contracts/zod/device-preferences";

import { CookbooksSection } from "./cookbooks-section";
import { IngredientsSection } from "./ingredients-section";
import { NotesSection } from "./notes-section";
import { NutritionSection } from "./nutrition-section";
import { ProvenanceSection } from "./provenance-section";
import { RatingSection } from "./rating-section";
import { SourceSection } from "./source-section";
import { StepsSection } from "./steps-section";

/** The one mapping from a Recipe Section name to its card. A section with nothing to show renders
 * null, and `canUse` is whether the reader owns the recipe's rating and cookbooks. */
export function RecipeSectionCard({ name, canUse }: { name: RecipeSection; canUse: boolean }) {
  switch (name) {
    case "ingredients":
      return <IngredientsSection />;
    case "steps":
      return <StepsSection />;
    case "notes":
      return <NotesSection />;
    case "rating":
      return canUse ? <RatingSection /> : null;
    case "cookbooks":
      return canUse ? <CookbooksSection /> : null;
    case "nutrition":
      return <NutritionSection />;
    case "provenance":
      return <ProvenanceSection />;
    case "source":
      return <SourceSection />;
  }
}
