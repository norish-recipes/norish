"use client";

import type { ComponentProps, ElementType, ReactNode } from "react";
import Image from "next/image";
import UserAvatar from "@/components/shared/user-avatar";
import { ArrowTopRightOnSquareIcon, GlobeAltIcon } from "@heroicons/react/16/solid";
import { useFormatter, useTranslations } from "next-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { creditValues, useCreditImage } from "@norish/shared-react/recipes";
import { addBasePath } from "@norish/shared/lib/base-path";

import { FieldsCard } from "./fields-card";

type CreditedRecipe = {
  url: string | null;
  siteIcon: string | null;
  author?: { id?: string; name?: string | null; image?: string | null } | null;
  createdAt?: Date | string;
};

/** A credit's picture, with its glyph as the fallback. */
export function CreditDisc({ children, image }: { children: ReactNode; image?: string | null }) {
  const { path, loaded, onLoad, onError } = useCreditImage(image);

  return (
    <span
      aria-hidden
      className="bg-surface-secondary text-muted flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full"
    >
      {path && (
        <Image
          unoptimized
          alt=""
          className="size-full bg-white"
          height={32}
          hidden={!loaded}
          loading="eager"
          src={addBasePath(path)}
          width={32}
          onError={onError}
          // Next also reports a request that failed before hydration as loaded.
          onLoad={(event) => (event.currentTarget.naturalWidth > 0 ? onLoad() : onError())}
        />
      )}
      {!loaded && children}
    </span>
  );
}

/** One credit: a picture or disc, its text, and an optional end piece. A `href` makes it a link. */
export function CreditRow({
  lead,
  end,
  children,
  ...props
}: ComponentProps<"a"> & { lead: ReactNode; end?: ReactNode; "data-testid"?: string }) {
  const Row = (props.href ? "a" : "div") as ElementType;

  return (
    <Row {...props} className="text-foreground flex min-h-14 items-center gap-3 py-2 no-underline">
      {lead}
      <div className="min-w-0 flex-1">{children}</div>
      {end}
    </Row>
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
  const { createdAt } = recipe;
  const { author, source } = creditValues(fields, recipe);

  return (
    <FieldsCard testId="credits-card">
      {author && (
        <CreditRow
          lead={<UserAvatar image={author.image} name={author.name} size="xs" userId={author.id} />}
        >
          <p className="truncate text-base">{t("addedBy", { name: author.name })}</p>
          {createdAt && (
            <p className="text-muted text-sm">
              {format.dateTime(new Date(createdAt), { dateStyle: "medium" })}
            </p>
          )}
        </CreditRow>
      )}
      {cookbooks}
      {source && (
        <CreditRow
          end={<ArrowTopRightOnSquareIcon aria-hidden className="text-muted size-4 shrink-0" />}
          href={source.url}
          lead={
            <CreditDisc key={source.icon} image={source.icon}>
              <GlobeAltIcon aria-hidden className="size-4" data-testid="source-globe" />
            </CreditDisc>
          }
          rel="noopener noreferrer"
          target="_blank"
          title={t("viewOriginal")}
        >
          <p className="text-muted text-sm">{t("source")}</p>
          <p className="truncate text-base font-semibold">{source.host}</p>
        </CreditRow>
      )}
    </FieldsCard>
  );
}
