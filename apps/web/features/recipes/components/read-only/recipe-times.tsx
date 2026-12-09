import { ClockIcon, FireIcon, WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import { reconcileCookingTime } from "@norish/shared/lib/cooking-time";
import { formatMinutesHM } from "@norish/shared/lib/helpers";

export type RecipeTimesRecipe = {
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
};

/** The recipe's prep, cook, Other Time and total, one line. `labelled` names each for a phone,
 * `withTotal` off where a Glance Bar already shows the total. Other Time is always named. */
export default function RecipeTimes({
  recipe,
  labelled = false,
  withTotal = true,
}: {
  recipe: RecipeTimesRecipe;
  labelled?: boolean;
  withTotal?: boolean;
}) {
  const t = useTranslations("recipes.detail");
  const tTime = useTranslations("recipes.cookingTime");
  const breakdown = reconcileCookingTime(recipe);

  if (!breakdown) return null;

  const icons = { prep: WrenchScrewdriverIcon, cook: FireIcon, other: ClockIcon, total: ClockIcon };
  const { segments, totalMinutes } = breakdown;
  // A lone prep, cook or total is already the total; a split gets the total after it.
  const all =
    segments.length > 1
      ? [...segments, { kind: "total" as const, minutes: totalMinutes }]
      : segments;
  const shown = all.filter(({ kind }) => withTotal || kind !== "total");

  if (shown.length === 0) return null;

  return (
    <div className="text-muted flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
      {shown.map(({ kind, minutes }) => {
        const Icon = icons[kind];

        return (
          <span key={kind} className="flex items-center gap-1">
            <Icon className="h-4 w-4" />
            {formatMinutesHM(minutes)}
            {kind === "other" ? ` ${tTime("other")}` : labelled ? ` ${t(kind)}` : ""}
          </span>
        );
      })}
    </div>
  );
}
