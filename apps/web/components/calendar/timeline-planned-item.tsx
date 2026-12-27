"use client";

import { memo } from "react";
import { useRouter } from "next/navigation";
import { SharedFromChip } from "@/components/shared/household-mark";
import { useRecipePrefetch } from "@/hooks/use-recipe-prefetch";
import { plannedRecipePath } from "@/lib/planned-recipe-path";
import { useDraggable } from "@dnd-kit/core";
import { useTranslations } from "next-intl";

import type { CalendarEntry, EntryMark } from "@norish/shared-react/calendar";
import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { usePlannedItemText, usePlanRights } from "@norish/shared-react/calendar";

import { PlannedItemContent } from "./planned-item-content";

type TimelinePlannedItemProps = {
  item: CalendarEntry;
  onNoteClick?: (item: PlannedItemFromQuery) => void;
  onRecipeClick?: (item: PlannedItemFromQuery) => void;
};

/** A shared plan's recipe opens read-only, with Add to plan from this entry. */
export const sharedEntryPath = (item: PlannedItemFromQuery) =>
  `/recipes/${item.recipeId}?entry=${item.id}`;

/** An entry's chip: a solid accent one naming both households for an own entry joined with a
 * shared one, else the shared plan's household. */
function EntryChip({ mark }: { mark: EntryMark }) {
  const t = useTranslations("calendar.plans");

  if (mark.kind === "shared") return <SharedFromChip household={mark.household} />;

  return (
    <span className="bg-accent text-accent-foreground inline-flex h-6 max-w-40 shrink-0 items-center rounded-full px-2 text-xs font-medium">
      <span className="truncate">{t("withHousehold", { name: mark.household.name })}</span>
    </span>
  );
}

export const TimelinePlannedItem = memo(function TimelinePlannedItem({
  item,
  onNoteClick,
  onRecipeClick,
}: TimelinePlannedItemProps) {
  const router = useRouter();
  const tShared = useTranslations("recipes.savedCopy");
  const { title } = usePlannedItemText()(item);
  const { canChange, opens, mark, ringed, sharedFrom } = usePlanRights().ofEntry(item);

  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: item.id,
    data: {
      type: "item",
      item,
    },
    // Another household's entry, or one not known yet to be the reader's, stays put.
    disabled: !canChange,
  });

  const isRecipe = item.itemType === "recipe";

  // Prefetch recipe data when item enters viewport
  const prefetchRef = useRecipePrefetch(item.recipeId ?? "", isRecipe && !!item.recipeId);

  const handleClick = () => {
    if (opens === "recipe") router.push(sharedEntryPath(item));
    else if (opens !== "entry") return;
    else if (isRecipe && onRecipeClick) onRecipeClick(item);
    else if (!isRecipe && onNoteClick) onNoteClick(item);
  };

  const handleDoubleClick = () => {
    if (opens === "entry" && isRecipe && item.recipeId) {
      router.push(plannedRecipePath({ ...item, recipeId: item.recipeId }));
    }
  };

  const content = (
    <div
      ref={setNodeRef}
      className={`touch-pan-y py-1.5 ${canChange ? (isDragging ? "cursor-grabbing opacity-40" : "cursor-grab") : ""} ${ringed ? "ring-household rounded-xl px-1.5 ring-2" : ""}`}
      data-testid={`calendar-entry-${item.id}`}
      // A shared entry is no drag handle: dnd-kit would mark it disabled, inside its open button.
      {...(canChange ? { ...attributes, ...listeners } : {})}
    >
      <PlannedItemContent item={item} mark={mark ? <EntryChip mark={mark} /> : null} />
    </div>
  );

  // Wrap in button for click handling: an own entry opens its panel, a shared recipe its page.
  if (opens === "recipe" || (opens === "entry" && (onRecipeClick || onNoteClick))) {
    return (
      <div ref={prefetchRef}>
        <button
          // A shared plan's entry says whose plan it is on, chip or not.
          aria-label={
            sharedFrom ? `${title}, ${tShared("sharedBy", { name: sharedFrom.name })}` : undefined
          }
          className="focus-visible:ring-focus block w-full rounded-xl text-left focus:outline-none focus-visible:ring-2"
          type="button"
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
        >
          {content}
        </button>
      </div>
    );
  }

  return <div ref={prefetchRef}>{content}</div>;
});
