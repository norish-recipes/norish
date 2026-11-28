import type { NativeStackHeaderItem } from "expo-router/native-stack";
import { useText } from "@/lib/i18n/use-text";
import { calendarDayRoute, cookbookRoute, recipeRoute } from "@/lib/tab-routes";
import { useRouter } from "expo-router";

import type { SavedCopyDto } from "@norish/shared/contracts";
import { showOwnPlan } from "@norish/shared-react/calendar";
import { useSharedCopy } from "@norish/shared-react/recipes";

/** Where the household's copy opens: a plan entry on its day in the calendar. */
const copyRoute = (copy: SavedCopyDto) =>
  copy.kind === "cookbook"
    ? cookbookRoute(copy.id)
    : copy.kind === "plannedRecipe"
      ? calendarDayRoute(copy.date)
      : recipeRoute(copy.id);

/** Save, or Open copy, as an icon-only glass header button where the heart goes, on a recipe or
 * cookbook the household views only through a Household Share; Add to plan, or Open plan, for a
 * shared plan's entry. None on anything else. */
export function useCopyHeaderItem(
  source: { kind: "recipe" | "cookbook" | "plannedRecipe"; id: string } | null
): NativeStackHeaderItem[] {
  const router = useRouter();
  const label = useText();
  const { available, kind, words, saved, press, isPending } = useSharedCopy(source);

  if (!available) return [];

  return [
    {
      type: "button",
      label: label(`recipes.savedCopy.${saved ? words.open : words.save}`),
      icon: {
        type: "sfSymbol",
        name: saved
          ? "arrow.up.right.square"
          : kind === "plannedRecipe"
            ? "calendar.badge.plus"
            : "bookmark",
      },
      identifier: `${kind}-saved-copy`,
      disabled: isPending,
      onPress: () =>
        press((copy) => {
          // The reader's new entry is on their own plan, not on the one it came from.
          if (copy.kind === "plannedRecipe") showOwnPlan();
          router.push(copyRoute(copy));
        }),
    },
  ];
}
