import React from "react";
import { useShareLinkSheet } from "@/components/share-link-sheet";
import { Sheet } from "@/components/sheet";
import { useLocalSearchParams } from "expo-router";
import { useIntl } from "react-intl";

import { useCookbookQuery } from "@norish/shared-react/recipes";

/** The cookbook's Share Links, under its title; the actions wait until the cookbook is read. */
export function CookbookShareScreen() {
  const intl = useIntl();
  const { cookbookId = "" } = useLocalSearchParams<{ cookbookId: string }>();
  const { cookbook } = useCookbookQuery(cookbookId);
  const { actions, body } = useShareLinkSheet(
    { kind: "cookbook", id: cookbookId },
    cookbook?.title
  );

  return (
    <Sheet
      {...(cookbook ? actions : undefined)}
      name="cookbook-share"
      subtitle={cookbook?.title}
      title={intl.formatMessage({ id: "recipes.sharePanel.cookbookTitle" })}
    >
      {cookbook ? body : null}
    </Sheet>
  );
}
