"use client";

import OriginFlag from "@/components/recipes/origin-flag";
import { Fields, FieldsCard } from "@/features/recipes/components/read-only/fields-card";
import { SectionFrame } from "@/features/recipes/components/read-only/section-frame";
import { Skeleton } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { useLoadedPageRecipe, usePageEnrichment } from "@norish/shared-react/recipes";
import { countryEndonym } from "@norish/shared/lib/recipe-provenance";

/**
 * Where the dish comes from. The country reads as its stored written name, else the code's endonym;
 * that, the region and the note are recipe content and are never translated.
 */
export default function ProvenanceCard({ fields }: { fields: readonly RecipeField[] }) {
  const recipe = useLoadedPageRecipe();
  const enrichment = usePageEnrichment();
  const locale = useLocale();
  const t = useTranslations("recipes.provenance");
  const tForm = useTranslations("recipes.form");

  if (enrichment.isBusy("recipe-provenance")) {
    return (
      <SectionFrame testId="origin-card" title={t("title")}>
        <div className="space-y-2">
          <Skeleton className="h-6 w-40 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
        </div>
      </SectionFrame>
    );
  }

  return (
    <FieldsCard testId="origin-card">
      <Fields
        fields={[
          fields.includes("country") && {
            label: tForm("originCountry"),
            value: (
              <>
                <OriginFlag className="me-1.5" originCountry={recipe.originCountry} />
                {recipe.originCountryName ?? countryEndonym(recipe.originCountry, locale)}
              </>
            ),
          },
          fields.includes("region") && { label: t("region"), value: recipe.originRegion },
        ]}
      />
      {fields.includes("provenanceNote") && (
        <p className="text-muted py-3 text-base leading-relaxed">{recipe.provenanceNote}</p>
      )}
    </FieldsCard>
  );
}
