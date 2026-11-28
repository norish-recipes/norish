import type { NativeStackHeaderItem } from "expo-router/native-stack";
import { useText } from "@/lib/i18n/use-text";
import { cookbookRoute, recipeRoute } from "@/lib/tab-routes";
import { useRouter } from "expo-router";

import { useHouseholdSharedCopy } from "@norish/shared-react/recipes";

/** Save, or Open copy, as an icon-only glass header button where the heart goes, on a recipe or
 * cookbook the household views only through a Household Share; none on anything else. */
export function useCopyHeaderItem(
  kind: "recipe" | "cookbook",
  id: string,
  shared: boolean
): NativeStackHeaderItem[] {
  const router = useRouter();
  const label = useText();
  const { available, words, saved, save, open, isPending } = useHouseholdSharedCopy(
    kind,
    id,
    shared
  );

  if (!available) return [];

  return [
    {
      type: "button",
      label: label(`recipes.savedCopy.${saved ? words.open : words.save}`),
      icon: {
        type: "sfSymbol",
        name: saved ? "arrow.up.right.square" : "bookmark",
      },
      identifier: `${kind}-saved-copy`,
      disabled: isPending,
      onPress: () =>
        saved
          ? void open((copy) =>
              router.push(copy.kind === "cookbook" ? cookbookRoute(copy.id) : recipeRoute(copy.id))
            )
          : save(),
    },
  ];
}
