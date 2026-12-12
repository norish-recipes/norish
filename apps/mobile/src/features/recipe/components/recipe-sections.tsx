import React from "react";

import type { RecipeTabSection } from "@norish/shared-react/recipes";

import { ClassificationSection } from "./classification-section";
import { CreditsSection } from "./credits-section";
import { IngredientsSection } from "./ingredients-section";
import { NotesSection } from "./notes-section";
import { NutritionSection } from "./nutrition-section";
import { OriginSection } from "./origin-section";
import { StepsSection } from "./steps-section";

/** The one mapping from a section's name to what draws it. */
export function RecipeSection({ section: { name, fields } }: { section: RecipeTabSection }) {
  switch (name) {
    case "ingredients":
      return <IngredientsSection />;
    case "steps":
      return <StepsSection />;
    case "notes":
      return <NotesSection fields={fields} />;
    case "nutrition":
      return <NutritionSection />;
    case "classification":
      return <ClassificationSection fields={fields} />;
    case "origin":
      return <OriginSection fields={fields} />;
    case "credits":
      return <CreditsSection fields={fields} />;
  }
}
