import React from "react";
import { useShareLinkSheet } from "@/components/share-link-sheet";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import { RecipeSheetGate } from "../components/recipe-sheet-gate";

/** The recipe's Share Links, under its name. */
export function RecipeShareScreen() {
  const intl = useIntl();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { actions, body } = useShareLinkSheet({ kind: "recipe", id });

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
