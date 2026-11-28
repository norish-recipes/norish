import type {
  NativeStackHeaderItem,
  NativeStackHeaderItemMenuAction,
  NativeStackHeaderItemMenuSubmenu,
} from "expo-router/native-stack";
import { useCardActions } from "@/hooks/use-card-actions";
import { useCopyHeaderItem } from "@/hooks/use-copy-header-item";
import { useText } from "@/lib/i18n/use-text";
import { recipeRoute } from "@/lib/tab-routes";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";

import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";
import {
  useActiveAllergies,
  useHiddenItemVisibility,
  usePermissions,
  useRights,
} from "@norish/shared-react/reader";
import {
  useFavoritesQuery,
  useLoadedPageRecipe,
  usePageEnrichment,
  usePageServings,
  useRecipePageStore,
  useShownLink,
} from "@norish/shared-react/recipes";

/** The AI actions a reader who may edit can ask for, in the order web's menu lists them. */
const AI_ACTIONS = [
  ["auto-tagging", "autoTag", "autoTagging"],
  ["auto-categorization", "autoCategorize", "autoCategorizing"],
  ["allergy-detection", "detectAllergies", "detectingAllergies"],
  ["nutrition-estimation", "estimateNutrition", "estimatingNutrition"],
  ["recipe-provenance", "inferProvenance", "inferringProvenance"],
  ["ingredient-linking", "linkIngredients", "linkingIngredients"],
  ["image-generation", "generateImage", "generatingImage"],
] as const satisfies readonly (readonly [RecipeEnrichmentKind, string, string])[];

/** The header's two items: the favourite heart and the actions menu; the heart is a Hidden Item.
 * A recipe only shared with the household, or shown from a Share Link, gets Save (or Open copy,
 * Open recipe, Add to plan) in the heart's place. */
export function useRecipeHeaderItems(): NativeStackHeaderItem[] {
  const router = useRouter();
  const [danger] = useThemeColor(["danger"] as const);
  const recipe = useLoadedPageRecipe();
  const actions = useCardActions();
  const enrichment = usePageEnrichment();
  const servings = usePageServings();
  const keepAwake = useRecipePageStore((state) => state.wakeLock !== "off");
  const setWakeLock = useRecipePageStore((state) => state.setWakeLock);
  const { isFavorite } = useFavoritesQuery();
  const { canUse, canEdit, canDelete, sharedFrom } = useRights().of(recipe);
  const showFavorites = useHiddenItemVisibility().showFavorites && canUse;
  const link = useShownLink();
  const copyItem = useCopyHeaderItem(
    link ?? (sharedFrom ? { kind: "recipe", id: recipe.id } : null)
  );
  // Opened from a shared plan's entry: Add to plan from it, beside Save.
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const planItem = useCopyHeaderItem(entry ? { kind: "plannedRecipe", id: entry } : null);
  const { allergies } = useActiveAllergies();
  const isAIEnabled = usePermissions((p) => p.isAIEnabled);
  const label = useText();
  const favourite = isFavorite(recipe.id);

  const ai = AI_ACTIONS.filter(
    ([kind]) => kind !== "allergy-detection" || allergies.length > 0
  ).map(([kind, idle, busy]) => {
    const state = enrichment.states[kind];
    const running = state === "queued" || state === "processing";

    return {
      type: "action" as const,
      label: label(`recipes.actions.${running ? busy : idle}`),
      subtitle: state === "idle" ? undefined : label(`recipes.enrichment.states.${state}`),
      icon: { type: "sfSymbol" as const, name: "sparkles" as const },
      disabled: running,
      onPress: () => enrichment.request(kind),
    };
  });

  const menu: (NativeStackHeaderItemMenuAction | NativeStackHeaderItemMenuSubmenu)[] = [
    ...(canEdit
      ? [
          {
            type: "action" as const,
            label: label("recipes.actions.shareLink"),
            icon: { type: "sfSymbol" as const, name: "link" as const },
            onPress: () => router.push(recipeRoute(recipe.id, "share")),
          },
        ]
      : []),
    // Filing and planning point the household's own data at the recipe: never a shared one.
    ...(canUse
      ? [
          {
            type: "action" as const,
            label: label("recipes.selection.addToCookbook"),
            icon: { type: "sfSymbol" as const, name: "book" as const },
            onPress: () => actions.addToCookbook(recipe),
          },
          {
            type: "action" as const,
            label: label("recipes.actions.plan"),
            icon: { type: "sfSymbol" as const, name: "calendar" as const },
            onPress: () => actions.plan(recipe),
          },
        ]
      : []),
    // Groceries take a recipe the server knows by id; a Share Link's has none.
    ...(link
      ? []
      : [
          {
            type: "action" as const,
            label: label("recipes.detail.addToGroceries"),
            icon: { type: "sfSymbol" as const, name: "bag" as const },
            onPress: () => actions.addToGroceries(recipe, servings),
          },
        ]),
    ...(canEdit
      ? [
          {
            type: "action" as const,
            label: label("common.actions.edit"),
            icon: { type: "sfSymbol" as const, name: "pencil" as const },
            onPress: () => router.push(recipeRoute(recipe.id, "edit")),
          },
        ]
      : []),
    {
      type: "action" as const,
      label: label(keepAwake ? "recipes.actions.screenOn" : "recipes.actions.keepScreenOn"),
      icon: { type: "sfSymbol" as const, name: "iphone" as const },
      state: keepAwake ? ("on" as const) : ("off" as const),
      onPress: () => setWakeLock(keepAwake ? "off" : "held"),
    },
    ...(isAIEnabled && canEdit
      ? [
          {
            type: "submenu" as const,
            label: label("recipes.actions.ai"),
            icon: { type: "sfSymbol" as const, name: "sparkles" as const },
            items: ai,
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            type: "action" as const,
            label: label("recipes.actions.delete"),
            icon: { type: "sfSymbol" as const, name: "trash" as const },
            destructive: true,
            onPress: () => actions.deleteRecipe(recipe, () => router.back()),
          },
        ]
      : []),
  ];

  return [
    ...copyItem,
    ...planItem,
    ...(showFavorites
      ? [
          {
            type: "button" as const,
            label: label(favourite ? "recipes.actions.unfavourite" : "recipes.actions.favourite"),
            icon: {
              type: "sfSymbol" as const,
              name: favourite ? ("heart.fill" as const) : ("heart" as const),
            },
            tintColor: favourite ? danger : undefined,
            identifier: "recipe-favourite",
            onPress: () => actions.toggleFavourite(recipe),
          },
        ]
      : []),
    {
      type: "menu" as const,
      label: label("recipes.actions.actionsLabel"),
      icon: { type: "sfSymbol" as const, name: "ellipsis" as const },
      identifier: "recipe-menu",
      menu: { items: menu },
    },
  ];
}
