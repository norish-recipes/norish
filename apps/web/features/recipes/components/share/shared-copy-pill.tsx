"use client";

import { useRouter } from "next/navigation";
import {
  ArrowTopRightOnSquareIcon,
  BookmarkIcon,
  CalendarDaysIcon,
} from "@heroicons/react/20/solid";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { SavedCopyDto } from "@norish/shared/contracts";
import { useSharedCopy } from "@norish/shared-react/recipes";
import {
  cssFloatingDockPill,
  cssFloatingPillContentClearance,
} from "@norish/web/config/css-tokens";

/** Where the household's copy opens: a plan entry on its day. */
function copyPath(copy: SavedCopyDto) {
  switch (copy.kind) {
    case "recipe":
      return `/recipes/${copy.id}`;
    case "cookbook":
      return `/cookbooks/${copy.id}`;
    case "plannedRecipe":
      return `/calendar?day=${copy.date}`;
  }
}

/** A Share Link page's one action, bottom-left: Save (or Add to plan), then Open once it has it. */
export function SharedCopyPill({ token, recipeId }: { token: string; recipeId: string | null }) {
  const t = useTranslations("recipes.savedCopy");
  const router = useRouter();
  const { available, kind, words, saved, save, open, isPending } = useSharedCopy(token, recipeId);
  const SaveIcon = kind === "plannedRecipe" ? CalendarDaysIcon : BookmarkIcon;

  if (!available) return null;

  return (
    <>
      {/* Room at the end of the page, so the pill never covers its last line. */}
      <div aria-hidden className="shrink-0" style={{ height: cssFloatingPillContentClearance }} />
      <div className="pointer-events-none fixed start-4 bottom-[max(env(safe-area-inset-bottom),1rem)] z-50">
        <Button
          className={`pointer-events-auto shadow-xl ${cssFloatingDockPill}`}
          isPending={isPending}
          variant="primary"
          onPress={() => (saved ? void open((copy) => router.push(copyPath(copy))) : save())}
        >
          {saved ? (
            <ArrowTopRightOnSquareIcon className="size-5" />
          ) : (
            <SaveIcon className="size-5" />
          )}
          {saved ? t(words.open) : t(words.save)}
        </Button>
      </div>
    </>
  );
}
