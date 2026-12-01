import React from "react";
import { useShareLinkSheet } from "@/components/share-link-sheet";
import { Sheet } from "@/components/sheet";
import { useCloseWhenGone } from "@/hooks/use-close-when-gone";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import { usePlannedRecipe } from "@norish/shared-react/calendar";
import { useShareLinkSubscription } from "@norish/shared-react/recipes";

/** A planned recipe's Share Links, under the recipe's name; closes once it is no longer a recipe. */
export function PlannedItemShareScreen() {
  const intl = useIntl();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { planned, gone } = usePlannedRecipe(id);
  const target = { kind: "plannedRecipe" as const, id };
  const { actions, body } = useShareLinkSheet(target, planned?.recipeName);

  useShareLinkSubscription(target);
  useCloseWhenGone(gone);

  return (
    <Sheet
      {...(planned ? actions : undefined)}
      name="planned-item-share"
      subtitle={planned?.recipeName ?? undefined}
      title={intl.formatMessage({ id: "recipes.sharePanel.plannedRecipeTitle" })}
    >
      {planned ? body : null}
    </Sheet>
  );
}
