import { originCountryLabel } from "@norish/shared/lib/recipe-provenance";
import { urlHost } from "@norish/shared/lib/url-host";

import type { RecipeField } from "./recipe-tabs";
import { infoTags } from "./use-page-section-content";

type Shown = readonly RecipeField[];

/** One labelled value of an Info card, as each app draws it. */
export type LabelledField<Value> = { label: string; value: Value };

/** The fields with a value, for a row that closes up around the others. */
export const filledFields = <Value>(fields: readonly LabelledField<Value | null>[]) =>
  fields.filter((field): field is LabelledField<Value> => field.value !== null);

/** What the classification card says, null where `fields` leaves one out. */
export function classificationValues(
  fields: Shown,
  recipe: {
    categories: readonly string[];
    tags: readonly { name: string }[];
    cuisines?: readonly { name: string }[];
  },
  categoryLabel: (category: string) => string
) {
  return {
    categories: fields.includes("categories")
      ? recipe.categories.map((category) => categoryLabel(category)).join(", ")
      : null,
    // A cuisine is a canonical identifier, shown verbatim in every locale.
    cuisines: fields.includes("cuisines")
      ? (recipe.cuisines ?? []).map((cuisine) => cuisine.name).join(", ")
      : null,
    tags: fields.includes("tags") ? infoTags(recipe).join(", ") : null,
  };
}

/** What the origin card says, null where `fields` leaves one out. */
export function originValues(
  fields: Shown,
  recipe: {
    originCountry?: string | null;
    originCountryName?: string | null;
    originRegion?: string | null;
    provenanceNote?: string | null;
  },
  locale: string
) {
  return {
    country: fields.includes("country") ? originCountryLabel(recipe, locale) : null,
    region: fields.includes("region") ? (recipe.originRegion ?? null) : null,
    note: fields.includes("provenanceNote") ? (recipe.provenanceNote ?? null) : null,
  };
}

/** Who and what the credits card names, null where `fields` leaves one out. */
export function creditValues<Author extends { name?: string | null }>(
  fields: Shown,
  {
    author,
    url,
    siteIcon,
  }: { author?: Author | null; url: string | null; siteIcon?: string | null }
) {
  return {
    author: fields.includes("author") && author?.name ? { ...author, name: author.name } : null,
    source:
      fields.includes("source") && url ? { url, host: urlHost(url), icon: siteIcon ?? null } : null,
  };
}
