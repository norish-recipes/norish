"use client";

import type { ReactNode } from "react";
import UserAvatar from "@/components/shared/user-avatar";
import { ArrowTopRightOnSquareIcon, GlobeAltIcon } from "@heroicons/react/16/solid";
import { useFormatter, useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";

import { FieldsCard } from "./fields-card";

type CreditedRecipe = {
  url: string | null;
  author?: { id?: string; name?: string | null; image?: string | null } | null;
  createdAt?: Date | string;
};

/** The host a recipe came from, or the stored string when it will not parse. */
function sourceLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The round disc a row without a picture leads with. */
export function CreditDisc({ children }: { children: ReactNode }) {
  return (
    <span className="bg-surface-secondary text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
      {children}
    </span>
  );
}

/** Who added the recipe, its cookbooks and where it came from, as rows of one card. */
export default function CreditsCard({
  recipe,
  fields,
  cookbooks,
}: {
  recipe: CreditedRecipe;
  fields: readonly RecipeField[];
  /** The page's cookbooks row, between the author and the source. */
  cookbooks?: ReactNode;
}) {
  const t = useTranslations("recipes.detail");
  const format = useFormatter();
  const { author, createdAt, url } = recipe;

  return (
    <FieldsCard testId="credits-card">
      {fields.includes("author") && author?.name && (
        <div className="flex min-h-14 items-center gap-3 py-2">
          <UserAvatar image={author.image} name={author.name} size="xs" userId={author.id} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base">{t("addedBy", { name: author.name })}</p>
            {createdAt && (
              <p className="text-muted text-sm">
                {format.dateTime(new Date(createdAt), { dateStyle: "medium" })}
              </p>
            )}
          </div>
        </div>
      )}
      {cookbooks}
      {fields.includes("source") && url && (
        <a
          className="text-foreground flex min-h-14 items-center gap-3 py-2 no-underline"
          href={url}
          rel="noopener noreferrer"
          target="_blank"
          title={t("viewOriginal")}
        >
          <CreditDisc>
            <GlobeAltIcon aria-hidden className="size-4" />
          </CreditDisc>
          <span className="min-w-0 flex-1">
            <span className="text-muted block text-sm">{t("source")}</span>
            <span className="block truncate text-base font-semibold">{sourceLabel(url)}</span>
          </span>
          <ArrowTopRightOnSquareIcon aria-hidden className="text-muted size-4 shrink-0" />
        </a>
      )}
    </FieldsCard>
  );
}
