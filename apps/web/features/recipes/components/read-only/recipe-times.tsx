import { useFormatter, useTranslations } from "next-intl";

import type { TimePart } from "@norish/shared-react/recipes";
import { formatMinutesHM } from "@norish/shared/lib/helpers";

import { EndSplitBar } from "./split-bar";

const COLORS: Record<TimePart["kind"], string> = {
  prep: "bg-warning",
  cook: "bg-success",
  other: "bg-muted",
};

/** Prep, cook and Other Time as one split bar, a lone prep or cook keeping its label. A lone
 * total is the Glance Bar's alone, so it draws nothing. */
export default function RecipeTimes({ parts: segments }: { parts: TimePart[] }) {
  const t = useTranslations("recipes.cookingTime");
  const format = useFormatter();

  if (segments.length === 0) return null;

  return (
    <EndSplitBar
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
        // A cook time stays at the right end even with no prep beside it.
        atEnd: kind === "cook",
      }))}
    />
  );
}
