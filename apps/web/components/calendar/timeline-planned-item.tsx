"use client";

import { memo } from "react";
import { useRouter } from "next/navigation";
import { SharedFromChip } from "@/components/shared/household-mark";
import { useRecipePrefetch } from "@/hooks/use-recipe-prefetch";
import { useDraggable } from "@dnd-kit/core";
import { useTranslations } from "next-intl";

import type { CalendarEntry } from "@norish/shared-react/calendar";
import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { usePlanSwitch } from "@norish/shared-react/calendar";
import { useRights } from "@norish/shared-react/reader";

import { PlannedItemContent } from "./planned-item-content";

type TimelinePlannedItemProps = {
  item: CalendarEntry;
  onNoteClick?: (item: PlannedItemFromQuery) => void;
  onRecipeClick?: (item: PlannedItemFromQuery) => void;
};

/** A shared plan's recipe opens read-only, with Add to plan from this entry. */
export const sharedEntryPath = (item: PlannedItemFromQuery) =>
  `/recipes/${item.recipeId}?entry=${item.id}`;

/** An own entry added from a shared one stands for both: a solid accent chip names them. */
function JoinedChip({ name }: { name: string }) {
  const t = useTranslations("calendar.plans");

  return (
    <span className="bg-accent text-accent-foreground inline-flex h-6 max-w-40 shrink-0 items-center rounded-full px-2 text-xs font-medium">
      <span className="truncate">{t("withHousehold", { name })}</span>
    </span>
  );
}

export const TimelinePlannedItem = memo(function TimelinePlannedItem({
  item,
  onNoteClick,
  onRecipeClick,
}: TimelinePlannedItemProps) {
  const router = useRouter();
  const rights = useRights();
  const { canChange, sharedFrom } = rights.ofEntry(item);
  const joined = item.joinedWith
    ? rights.ofEntry({ householdId: item.joinedWith }).sharedFrom
    : null;
  const layered = usePlanSwitch().plan === "all";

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

  const opensShared = !canChange && isRecipe && !!item.recipeId;

  const handleClick = () => {
    if (opensShared) router.push(sharedEntryPath(item));
    else if (!canChange) return;
    else if (isRecipe && onRecipeClick) onRecipeClick(item);
    else if (!isRecipe && onNoteClick) onNoteClick(item);
  };

  const handleDoubleClick = () => {
    if (canChange && isRecipe && item.recipeId) {
      router.push(`/recipes/${item.recipeId}`);
    }
  };

  const mark = joined ? (
    <JoinedChip name={joined.name} />
  ) : layered && sharedFrom ? (
    <SharedFromChip household={sharedFrom} />
  ) : null;

  const content = (
    <div
      ref={setNodeRef}
      className={`touch-pan-y py-1.5 ${canChange ? (isDragging ? "cursor-grabbing opacity-40" : "cursor-grab") : ""} ${layered && sharedFrom ? "ring-household rounded-xl px-1.5 ring-2" : ""}`}
      data-testid={`calendar-entry-${item.id}`}
      // A shared entry is no drag handle: dnd-kit would mark it disabled, inside its open button.
      {...(canChange ? { ...attributes, ...listeners } : {})}
    >
      <PlannedItemContent item={item} mark={mark} />
    </div>
  );

  // Wrap in button for click handling: an own entry opens its panel, a shared recipe its page.
  if (opensShared || (canChange && (onRecipeClick || onNoteClick))) {
    return (
      <div ref={prefetchRef}>
        <button
          className="block w-full text-left focus:outline-none"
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
