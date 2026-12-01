import React from "react";
import { useShareLinkSheet } from "@/components/share-link-sheet";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import { useRecipeQuery } from "@norish/shared-react/recipes";

import { RecipeSheetGate } from "../components/recipe-sheet-gate";

/** The recipe's Share Links, under its name. */
export function RecipeShareScreen() {
  const intl = useIntl();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe } = useRecipeQuery(id);
  const { actions, body } = useShareLinkSheet({ kind: "recipe", id }, recipe?.name);

  return (
    <RecipeSheetGate
      subtitle
      actions={actions}
      name="recipe-share"
      title={intl.formatMessage({ id: "recipes.sharePanel.title" })}
    >
      {body}
    </RecipeSheetGate>
  );
}
