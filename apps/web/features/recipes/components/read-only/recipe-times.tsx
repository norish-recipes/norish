import { ClockIcon, FireIcon, WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import { formatMinutesHM } from "@norish/shared/lib/helpers";

export type RecipeTimesRecipe = {
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
};

/** The prep, cook and total time a recipe stores, one line; `labelled` names each for a phone. */
export default function RecipeTimes({
  recipe,
  labelled = false,
}: {
  recipe: RecipeTimesRecipe;
  labelled?: boolean;
}) {
  const t = useTranslations("recipes.detail");
  const stored = [
    { key: "prep" as const, icon: WrenchScrewdriverIcon, minutes: recipe.prepMinutes },
    { key: "cook" as const, icon: FireIcon, minutes: recipe.cookMinutes },
    { key: "total" as const, icon: ClockIcon, minutes: recipe.totalMinutes },
  ].flatMap(({ minutes, ...time }) => (minutes && minutes > 0 ? [{ ...time, minutes }] : []));

  if (stored.length === 0) return null;

  return (
    <div className="text-muted flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
      {stored.map(({ key, icon: Icon, minutes }) => (
        <span key={key} className="flex items-center gap-1">
          <Icon className="h-4 w-4" />
          {formatMinutesHM(minutes)}
          {labelled ? ` ${t(key)}` : ""}
        </span>
      ))}
    </div>
  );
}
