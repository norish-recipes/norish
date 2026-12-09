import { useFormatter, useTranslations } from "next-intl";

import type { CookingTimeSegment } from "@norish/shared/lib/cooking-time";
import { reconcileCookingTime } from "@norish/shared/lib/cooking-time";
import { formatMinutesHM } from "@norish/shared/lib/helpers";

import { SplitBar } from "./split-bar";

export type RecipeTimesRecipe = {
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
};

const COLORS = { prep: "bg-warning", cook: "bg-success", other: "bg-muted" };

/** Prep, cook and Other Time as one split bar, a lone prep or cook keeping its label. A lone
 * total is the Glance Bar's alone, so it draws nothing. */
export default function RecipeTimes({ recipe }: { recipe: RecipeTimesRecipe }) {
  const t = useTranslations("recipes.cookingTime");
  const format = useFormatter();
  const segments = (reconcileCookingTime(recipe)?.segments ?? []).filter(
    (segment): segment is CookingTimeSegment & { kind: keyof typeof COLORS } =>
      segment.kind !== "total"
  );

  if (segments.length === 0) return null;

  return (
    <SplitBar
      label={format.list(
        segments.map(({ kind, minutes }) => `${t(kind)} ${formatMinutesHM(minutes)}`),
        { type: "conjunction" }
      )}
      segments={segments.map(({ kind, minutes }) => ({
        key: kind,
        weight: minutes,
        colorClassName: COLORS[kind],
        name: t(kind),
        value: formatMinutesHM(minutes),
        testId: `recipe-times-${kind}`,
      }))}
    />
  );
}
