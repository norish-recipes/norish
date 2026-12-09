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
import { useServerVersionQuery } from "@norish/shared-react/config";
import {
  useActiveAllergies,
  useDevicePreferencesLoaded,
  useHiddenItemVisibility,
  usePermissions,
  useRights,
} from "@norish/shared-react/reader";
import {
  useFavoritesQuery,
  useLoadedPageRecipe,
  usePageAbilities,
  usePageEnrichment,
  usePageServings,
  useRecipePageStore,
} from "@norish/shared-react/recipes";
import { isUpdateAvailable } from "@norish/shared/lib/version";

/** The first server that stores a Section Order. */
const ARRANGE_SERVER_VERSION = "0.29.0";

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

/** The header's heart (a Hidden Item) and actions menu; a recipe only shared or shown from a Share
 * Link gets Save, Open copy, Open recipe or Plan in the heart's place. */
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
  const { canUse, canEdit, canDelete, sharedFrom, readOnly } = useRights().of(recipe);
  const showFavorites = useHiddenItemVisibility().showFavorites && canUse;
  const { link } = usePageAbilities();
  const copyItem = useCopyHeaderItem(
    link ?? (sharedFrom ? { kind: "recipe", id: recipe.id } : null)
  );
  // A planned recipe's link: Save the recipe alone, beside Plan.
  const recipeItem = useCopyHeaderItem(link ? { ...link, recipeOnly: true } : null);
  // Opened from a shared plan's entry: Plan from it, beside Save.
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const planItem = useCopyHeaderItem(entry ? { kind: "plannedRecipe", id: entry } : null);
  const { allergies } = useActiveAllergies();
  const isAIEnabled = usePermissions((p) => p.isAIEnabled);
  const label = useText();
  const favourite = isFavorite(recipe.id);
  const serverVersion = useServerVersionQuery();
  // Begun before the stored choices load, the draft would be the defaults.
  const arrangeable =
    useDevicePreferencesLoaded() &&
    serverVersion !== undefined &&
    !isUpdateAvailable(serverVersion, ARRANGE_SERVER_VERSION);

  const ai = AI_ACTIONS.filter(
    ([kind]) => kind !== "allergy-detection" || allergies.length > 0
  ).map(([kind, idle, busy]) => {
    const state = enrichment.states[kind];
    const running = state === "queued" || state === "processing";

    return {
      type: "action" as const,
      label: label(`recipes.actions.${running ? busy : idle}`),
      description: state === "idle" ? undefined : label(`recipes.enrichment.states.${state}`),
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
    ...(readOnly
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
    // Arranging is the reader's own, so a recipe shown from a Share Link, which has defaults, has none.
    ...(link || !arrangeable
      ? []
      : [
          {
            type: "action" as const,
            label: label("recipes.actions.arrangePage"),
            icon: { type: "sfSymbol" as const, name: "arrow.up.arrow.down" as const },
            onPress: () => router.push(recipeRoute(recipe.id, "arrange")),
          },
        ]),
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
            multiselectable: true,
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
    ...recipeItem,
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
      // A single-selection menu (the default) checks whichever action was tapped last.
      menu: { multiselectable: true, items: menu },
    },
  ];
}
