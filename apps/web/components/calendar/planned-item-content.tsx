"use client";

import type { ReactNode } from "react";
import { Fragment, memo } from "react";
import { PlannedItemThumbnail } from "@/components/calendar/planned-item-thumbnail";
import { useTranslations } from "next-intl";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { ownServings } from "@norish/shared-react/calendar/todays-meals";

/** Calories and servings, for a recipe only; servings that are not the recipe's stand out. */
function buildItemSubtitle(
  item: PlannedItemFromQuery,
  translations: { serving: string; servings: string }
): ReactNode[] {
  const parts: ReactNode[] = [];

  if (item.itemType === "recipe") {
    if (item.calories && item.calories > 0) {
      parts.push(`${item.calories} kcal`);
    }
    if (item.servings && item.servings > 0) {
      const text = `${item.servings} ${item.servings === 1 ? translations.serving : translations.servings}`;

      parts.push(
        ownServings(item) ? (
          <span className="bg-surface-secondary text-foreground rounded-full px-2 font-medium">
            {text}
          </span>
        ) : (
          text
        )
      );
    }
  }

  return parts.flatMap((part, index) =>
    index
      ? [" · ", <Fragment key={index}>{part}</Fragment>]
      : [<Fragment key={index}>{part}</Fragment>]
  );
}

type PlannedItemContentProps = {
  item: PlannedItemFromQuery;
  /** Additional container classes */
  className?: string;
  /** A chip after the title: the household of a shared entry. */
  mark?: ReactNode;
};

/** A planned item's thumbnail, title and subtitle, in its day and under the dragging pointer. */
export const PlannedItemContent = memo(function PlannedItemContent({
  item,
  className = "",
  mark,
}: PlannedItemContentProps) {
  const t = useTranslations("calendar.timeline");

  const title = item.itemType === "recipe" ? item.recipeName : item.title;

  const subtitle = buildItemSubtitle(item, {
    serving: t("serving"),
    servings: t("servings"),
  });

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <PlannedItemThumbnail alt={title ?? ""} image={item.recipeImage} itemType={item.itemType} />

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-foreground truncate text-sm font-medium" title={title ?? ""}>
          {title || t("untitled")}
        </span>

        {subtitle.length > 0 && <span className="text-muted truncate text-xs">{subtitle}</span>}
      </div>
      {mark}
    </div>
  );
});
