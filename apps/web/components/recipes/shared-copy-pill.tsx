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

import type { SharedCopy } from "@norish/shared-react/recipes";
import type { SavedCopyDto } from "@norish/shared/contracts";
import { showOwnPlan } from "@norish/shared-react/calendar";
import { useSharedCopy } from "@norish/shared-react/recipes";
import { cssFloatingDockPill } from "@norish/web/config/css-tokens";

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

/** The pill itself: Save (or Plan), then Open once the household has its copy. */
function CopyPillButton({ action, className }: { action: SharedCopy; className: string }) {
  const t = useTranslations("recipes.savedCopy");
  const router = useRouter();
  const { kind, label, saved, press, isPending } = action;
  const SaveIcon = kind === "plannedRecipe" ? CalendarDaysIcon : BookmarkIcon;

  return (
    <Button
      className={`shadow-xl ${cssFloatingDockPill} ${className}`}
      isPending={isPending}
      variant="primary"
      onPress={() =>
        press((copy) => {
          // The reader's new entry is on their own plan, not on the one it came from.
          if (copy.kind === "plannedRecipe") showOwnPlan();
          router.push(copyPath(copy));
        })
      }
    >
      {saved ? <ArrowTopRightOnSquareIcon className="size-5" /> : <SaveIcon className="size-5" />}
      {t(label)}
    </Button>
  );
}

/** A Share Link page's Save, or a planned recipe's Save and Plan: the last child of the page's
 * column, stuck to the screen's bottom in it, bottom-left on a phone and bottom-right wider. */
export function SharedCopyPill({ token, recipeId }: { token: string; recipeId: string | null }) {
  const recipe = useSharedCopy({ token, recipeId, recipeOnly: true });
  const action = useSharedCopy({ token, recipeId });
  const shown = [recipe, action].filter((copy) => copy.available);

  if (shown.length === 0) return null;

  return (
    <div className="pointer-events-none sticky bottom-[max(env(safe-area-inset-bottom),1rem)] z-50 mt-auto flex gap-2 md:justify-end">
      {shown.map((copy) => (
        <CopyPillButton key={copy.kind} action={copy} className="pointer-events-auto" />
      ))}
    </div>
  );
}

/** Save on a recipe or cookbook seen through a Household Share, and Plan beside it from a
 * shared plan's entry (`entryId`): bottom-left over the nav on a phone, bottom-right wider. */
export function HouseholdCopyPill({
  kind,
  id,
  shared,
  entryId,
}: {
  kind: "recipe" | "cookbook";
  id: string;
  shared: boolean;
  entryId?: string;
}) {
  const action = useSharedCopy(shared ? { kind, id } : null);
  const plan = useSharedCopy(entryId ? { kind: "plannedRecipe", id: entryId } : null);
  const dock = useFloatingDock({ align: useIsMobile() ? "start" : "end", hideWithNav: true });
  const shown = [action, plan].filter((copy) => copy.available);

  if (shown.length === 0) return null;

  return (
    <motion.div
      animate={dock.animate}
      className={`${dock.className} z-50 gap-2`}
      style={dock.style}
      transition={dock.transition}
    >
      {shown.map((copy) => (
        <CopyPillButton key={copy.kind} action={copy} className={dock.pillClassName} />
      ))}
    </motion.div>
  );
}
