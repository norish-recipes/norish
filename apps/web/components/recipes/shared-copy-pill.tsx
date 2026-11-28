"use client";

import { useRouter } from "next/navigation";
import { useFloatingDock } from "@/hooks/use-floating-dock";
import { useIsMobile } from "@/hooks/use-is-mobile";
import {
  ArrowTopRightOnSquareIcon,
  BookmarkIcon,
  CalendarDaysIcon,
} from "@heroicons/react/20/solid";
import { Button } from "@heroui/react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";

import type { SharedCopyAction } from "@norish/shared-react/recipes";
import type { SavedCopyDto } from "@norish/shared/contracts";
import { useHouseholdSharedCopy, useSharedCopy } from "@norish/shared-react/recipes";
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

/** The pill itself: Save (or Add to plan), then Open once the household has its copy. */
function CopyPillButton({ action, className }: { action: SharedCopyAction; className: string }) {
  const t = useTranslations("recipes.savedCopy");
  const router = useRouter();
  const { kind, words, saved, save, open, isPending } = action;
  const SaveIcon = kind === "plannedRecipe" ? CalendarDaysIcon : BookmarkIcon;

  return (
    <Button
      className={`shadow-xl ${cssFloatingDockPill} ${className}`}
      isPending={isPending}
      variant="primary"
      onPress={() => (saved ? void open((copy) => router.push(copyPath(copy))) : save())}
    >
      {saved ? <ArrowTopRightOnSquareIcon className="size-5" /> : <SaveIcon className="size-5" />}
      {saved ? t(words.open) : t(words.save)}
    </Button>
  );
}

/** A Share Link page's one action, bottom-left. */
export function SharedCopyPill({ token, recipeId }: { token: string; recipeId: string | null }) {
  const action = useSharedCopy(token, recipeId);

  if (!action.available) return null;

  return (
    <>
      {/* Room at the end of the page, so the pill never covers its last line. */}
      <div aria-hidden className="shrink-0" style={{ height: cssFloatingPillContentClearance }} />
      <div className="pointer-events-none fixed start-4 bottom-[max(env(safe-area-inset-bottom),1rem)] z-50">
        <CopyPillButton action={action} className="pointer-events-auto" />
      </div>
    </>
  );
}

/** Save on a recipe or cookbook the reader's household views through a Household Share: over the
 * nav on a phone, bottom-left beside Cook; bottom-right from tablet width up. */
export function HouseholdCopyPill({
  kind,
  id,
  shared,
}: {
  kind: "recipe" | "cookbook";
  id: string;
  shared: boolean;
}) {
  const action = useHouseholdSharedCopy(kind, id, shared);
  const dock = useFloatingDock({ align: useIsMobile() ? "start" : "end", hideWithNav: true });

  if (!action.available) return null;

  return (
    <motion.div
      animate={dock.animate}
      className={`${dock.className} z-50`}
      style={dock.style}
      transition={dock.transition}
    >
      <CopyPillButton action={action} className={dock.pillClassName} />
    </motion.div>
  );
}
