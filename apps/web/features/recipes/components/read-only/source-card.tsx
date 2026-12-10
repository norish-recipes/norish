"use client";

import UserAvatar from "@/components/shared/user-avatar";
import { ArrowTopRightOnSquareIcon, GlobeAltIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import { hasSource } from "@norish/shared-react/recipes";

import { SectionFrame } from "./section-frame";

type SourceRecipeLike = {
  url: string | null;
  author?: { id?: string; name?: string | null; image?: string | null } | null;
};

type SourceCardProps = {
  recipe: SourceRecipeLike;
};

/** The host a recipe came from, or the stored string when it will not parse. */
function sourceLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Where a recipe came from, as a card of its own — legible, rather than the
 * five-pixel icon that used to sit beside the title.
 *
 * The site it was imported from and the person who imported it are the same
 * question asked twice, so they answer it together as two rows of one list: a
 * leading mark, the name, and — where the row goes somewhere — a hint that it
 * does. Left as free-floating lines they read as two unrelated scraps in a
 * mostly empty card. A recipe with neither has no card.
 */
export default function SourceCard({ recipe }: SourceCardProps) {
  const t = useTranslations("recipes.detail");

  // Narrowed to a name that is actually there, so the credit line never reads
  // "Added by null".
  const author = recipe.author?.name ? { ...recipe.author, name: recipe.author.name } : null;

  if (!hasSource(recipe)) return null;

  return (
    <SectionFrame title={t("source")}>
      {/* The same divided list the Nutrition details use, so two rows read as a list. */}
      <div className="divide-border divide-y">
        {recipe.url && (
          <a
            className="text-foreground flex min-h-12 items-center gap-3 py-2 no-underline"
            href={recipe.url}
            rel="noopener noreferrer"
            target="_blank"
            title={t("viewOriginal")}
          >
            <span className="bg-surface-secondary text-muted flex size-8 shrink-0 items-center justify-center rounded-full">
              <GlobeAltIcon aria-hidden className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-base">{sourceLabel(recipe.url)}</span>
            <ArrowTopRightOnSquareIcon aria-hidden className="text-muted size-4 shrink-0" />
          </a>
        )}

        {author && (
          <div className="flex min-h-12 items-center gap-3 py-2">
            <UserAvatar image={author.image} name={author.name} size="xs" userId={author.id} />
            <span className="text-muted min-w-0 flex-1 truncate text-base">
              {t("addedBy", { name: author.name })}
            </span>
          </div>
        )}
      </div>
    </SectionFrame>
  );
}
