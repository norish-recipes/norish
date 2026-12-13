"use client";

import OriginFlag from "@/components/recipes/origin-flag";
import { Fields, FieldsCard } from "@/features/recipes/components/read-only/fields-card";
import { SectionFrame } from "@/features/recipes/components/read-only/section-frame";
import { Skeleton } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { originValues, useLoadedPageRecipe, usePageEnrichment } from "@norish/shared-react/recipes";

/** Where the dish comes from, in the recipe's own words, which are never translated. */
export default function OriginCard({ fields }: { fields: readonly RecipeField[] }) {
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

  const { country, region, note } = originValues(fields, recipe, locale);

  return (
    <FieldsCard testId="origin-card">
      <Fields
        fields={[
          {
            label: tForm("originCountry"),
            value: country && (
              <>
                <OriginFlag className="me-1.5" originCountry={recipe.originCountry} />
                {country}
              </>
            ),
          },
          { label: t("region"), value: region },
        ]}
      />
      {note && <p className="text-muted py-3 text-base leading-relaxed">{note}</p>}
    </FieldsCard>
  );
}
