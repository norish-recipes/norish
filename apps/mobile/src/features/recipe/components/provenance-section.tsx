import React from "react";
import { Text, View } from "react-native";
import { Chip } from "heroui-native";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, usePageEnrichment } from "@norish/shared-react/recipes";
import { hasSubstantiveProvenance } from "@norish/shared/lib/recipe-enrichment";
import { countryEndonym, countryFlagEmoji } from "@norish/shared/lib/recipe-provenance";

import { ClampedText } from "./clamped-text";
import { SectionCard } from "./section-card";

/** Where the dish comes from: the country as its title, the note clamped to three lines, the
 * region and the cuisines. */
export function ProvenanceSection() {
  const intl = useIntl();
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();
  const inferring = enrichment.isBusy("recipe-provenance");

  if (!hasSubstantiveProvenance(recipe) && !inferring) return null;

  const flag = countryFlagEmoji(recipe.originCountry);
  const country = inferring
    ? null
    : (recipe.originCountryName ?? countryEndonym(recipe.originCountry, intl.locale));
  const title = `${flag ? `${flag} ` : ""}${country ?? intl.formatMessage({ id: "recipes.provenance.title" })}`;

  return (
    <SectionCard testID="recipe-provenance" title={title}>
      {inferring ? (
        <Text className="text-muted pb-2 text-sm">
          {intl.formatMessage({ id: "recipes.actions.inferringProvenance" })}
        </Text>
      ) : (
        <View className="gap-3">
          {recipe.provenanceNote ? (
            <ClampedText
              className="text-foreground text-base leading-6"
              lines={3}
              text={recipe.provenanceNote}
            />
          ) : null}
          {recipe.originRegion ? (
            <View className="flex-row flex-wrap items-baseline gap-x-2">
              <Text className="text-muted text-sm">
                {intl.formatMessage({ id: "recipes.provenance.region" })}
              </Text>
              <Text className="text-foreground text-base">{recipe.originRegion}</Text>
            </View>
          ) : null}
          {recipe.cuisines.length > 0 ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-muted text-sm">
                {intl.formatMessage({ id: "recipes.provenance.cuisines" })}
              </Text>
              {recipe.cuisines.map((cuisine) => (
                <Chip key={cuisine.id} size="sm" variant="secondary">
                  {/* A canonical identifier: shown verbatim in every locale. */}
                  <Chip.Label>{cuisine.name}</Chip.Label>
                </Chip>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </SectionCard>
  );
}
