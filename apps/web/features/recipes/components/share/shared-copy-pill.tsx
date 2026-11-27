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
import { cssFloatingDockPill } from "@norish/web/config/css-tokens";

/** Per kind: the pill's words, its save icon, and where the household's copy opens. */
const ACTIONS = {
  recipe: {
    save: "save",
    open: "open",
    Icon: BookmarkIcon,
    path: (copy: SavedCopyDto) => `/recipes/${copy.id}`,
  },
  cookbook: {
    save: "saveCookbook",
    open: "open",
    Icon: BookmarkIcon,
    path: (copy: SavedCopyDto) => `/cookbooks/${copy.id}`,
  },
  plannedRecipe: {
    save: "addToPlan",
    open: "openPlan",
    Icon: CalendarDaysIcon,
    path: (copy: SavedCopyDto) => `/calendar?day=${copy.date ?? ""}`,
  },
} as const;

/** A Share Link page's one action, bottom-left: Save (or Add to plan), then Open once it has it. */
export function SharedCopyPill({ token, recipeId }: { token: string; recipeId: string | null }) {
  const t = useTranslations("recipes.savedCopy");
  const router = useRouter();
  const { available, kind, saved, save, open, isPending } = useSharedCopy(token, recipeId);
  const action = ACTIONS[kind];

  if (!available) return null;

  return (
    <>
      {/* Room at the end of the page, so the pill never covers its last line. */}
      <div aria-hidden className="h-14 shrink-0" />
      <div className="pointer-events-none fixed start-4 bottom-[max(env(safe-area-inset-bottom),1rem)] z-50">
        <Button
          className={`pointer-events-auto shadow-xl ${cssFloatingDockPill}`}
          isPending={isPending}
          variant="primary"
          onPress={() =>
            saved ? void open((copy) => router.push(ACTIONS[copy.kind].path(copy))) : save()
          }
        >
          {saved ? (
            <ArrowTopRightOnSquareIcon className="size-5" />
          ) : (
            <action.Icon className="size-5" />
          )}
          {saved ? t(action.open) : t(action.save)}
        </Button>
      </div>
    </>
  );
}
