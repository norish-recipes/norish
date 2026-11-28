import type { NativeStackHeaderItem } from "expo-router/native-stack";
import { useText } from "@/lib/i18n/use-text";
import { calendarDayRoute, cookbookRoute, recipeRoute } from "@/lib/tab-routes";
import { useRouter } from "expo-router";

import type { CopySource } from "@norish/shared-react/recipes";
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

/** Save, Open copy or Open recipe as a glass header button in the heart's place, for a Share Link
 * or a `source` seen only through a Household Share; Add to plan or Open plan for a plan entry. */
export function useCopyHeaderItem(source: CopySource | null): NativeStackHeaderItem[] {
  const router = useRouter();
  const text = useText();
  const { available, kind, label, saved, press, isPending } = useSharedCopy(source);

  if (!available) return [];

  return [
    {
      type: "button",
      label: text(`recipes.savedCopy.${label}`),
      icon: {
        type: "sfSymbol",
        // The plan's own icon, so Open plan reads apart from an Open copy beside it.
        name: kind === "plannedRecipe" ? "calendar" : saved ? "arrow.up.right.square" : "bookmark",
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
