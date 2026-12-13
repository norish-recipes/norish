import React from "react";
import { Text } from "react-native";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { originValues, useLoadedPageRecipe, usePageEnrichment } from "@norish/shared-react/recipes";
import { countryFlagEmoji } from "@norish/shared/lib/recipe-provenance";

import { FieldsCard, fieldsRow } from "./fields-card";
import { SectionCard } from "./section-card";

/** Where the dish comes from: the country and region, then the note in full. */
export function OriginSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();

  if (enrichment.isBusy("recipe-provenance")) {
    return (
      <SectionCard
        testID="recipe-origin"
        title={intl.formatMessage({ id: "recipes.provenance.title" })}
      >
        <Text className="text-muted text-sm">
          {intl.formatMessage({ id: "recipes.actions.inferringProvenance" })}
        </Text>
      </SectionCard>
    );
  }

  const { country, region, note } = originValues(fields, recipe, intl.locale);
  const flag = countryFlagEmoji(recipe.originCountry);

  return (
    <FieldsCard testID="recipe-origin">
      {fieldsRow([
        {
          label: intl.formatMessage({ id: "recipes.form.originCountry" }),
          value: country && `${flag ? `${flag} ` : ""}${country}`,
        },
        { label: intl.formatMessage({ id: "recipes.provenance.region" }), value: region },
      ])}
      {note && <Text className="text-muted py-3 text-base leading-6">{note}</Text>}
    </FieldsCard>
  );
}
