import React from "react";
import { Text } from "react-native";
import { plainText } from "@/lib/plain-text";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe } from "@norish/shared-react/recipes";

import { SectionCard } from "./section-card";

export function NotesSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();

  if (!recipe.notes) return null;

  return (
    <SectionCard testID="recipe-notes" title={intl.formatMessage({ id: "recipes.detail.notes" })}>
      <Text className="text-foreground text-base leading-6">{plainText(recipe.notes)}</Text>
    </SectionCard>
  );
}
