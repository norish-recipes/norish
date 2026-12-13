import type { GroceriesSection } from "@/lib/groceries-section";
import type { PageAction } from "@/lib/page-action";
import {
  addRecipesAction,
  groceriesAction,
  libraryAction,
  PLAN_RECIPE,
  recipeAction,
} from "@/lib/page-action";
import { cookbookIdOf, TAB_ROUTES } from "@/lib/tab-routes";

import type { LibraryTypeFilter } from "@norish/shared/contracts";

/** The recipe a page shows, null while it is loading or missing. */
type PageRecipe = { id: string } | null;

/** The screen the accessory is for: its path, its recipe when that is a shown recipe's page, and
 * `search` when it is in the Search tab's stack, whose pages have no path of their own to say so. */
export type AccessoryScreen = { path: string; recipe?: PageRecipe; search?: boolean };

/** What the accessory holds: an action (none on Search's own pages), and the timer capsule while a timer exists. */
export type AccessoryPlan = { add: PageAction | null; capsule: boolean };

// Recipes is every other path.
const PATH_TABS = ["groceries", "calendar"] as const;

/** What the Recipes tab adds: a cookbook on the Cookbooks lens at the root, recipes to a cookbook
 * the Reader may edit on its page (nothing on any other cookbook's), else a recipe. */
const recipesAdd = (path: string, lens: LibraryTypeFilter, editableCookbook: string | null) => {
  const cookbookId = cookbookIdOf(path);

  if (cookbookId === undefined)
    return libraryAction(path === TAB_ROUTES.recipes.root ? lens : "all");

  return cookbookId === editableCookbook ? addRecipesAction(cookbookId) : null;
};

const tabOf = (path: string) => PATH_TABS.find((tab) => path.startsWith(TAB_ROUTES[tab].root));

/** The tab `path` is on: its own first segment, Recipes for the library, its pages and sheets;
 * Search, `inSearch`, for every page of its stack. */
export function shellTab(path: string, inSearch = false) {
  const first = path.split("/")[1];

  if (inSearch) return "search";

  return first === "groceries" || first === "calendar" ? first : "recipes";
}

/** The tab page shown at `path`: itself on a tab, else the last one, under a root sheet such as the
 * timers, so the accessory keeps that page's action while the sheet opens and closes. */
export const tabPage = (path: string, onTab: boolean, lastTabPage: string) =>
  onTab ? path : lastTabPage;

/** The screen the accessory is for at `path` (in Search's stack when `search`): the recipe's once
 * its page is `shown`, until then the last path that was not a recipe's. */
export function accessoryScreen(
  path: string,
  recipeId: string | undefined,
  lastNonRecipePath: string,
  shown: { id: string; recipe: PageRecipe } | null,
  search = false
): AccessoryScreen {
  const inSearch = search ? { search } : {};

  if (recipeId === undefined) return { path, ...inSearch };
  if (recipeId === shown?.id) return { path, recipe: shown.recipe, ...inSearch };
  if (search) return { path: lastNonRecipePath, ...inSearch };

  // A recipe opens on the Recipes tab, though the way in was another tab's.
  return { path: tabOf(lastNonRecipePath) ? TAB_ROUTES.recipes.root : lastNonRecipePath };
}

/** The accessory for `screen`: a recipe page's own, Add to pantry on the Pantry, else the tab's own;
 * none on a cookbook the Reader may not edit, nor on a calendar plan that takes no entry. */
export function accessoryPlan(
  { path, recipe, search }: AccessoryScreen,
  hasTimers: boolean,
  lens: LibraryTypeFilter,
  editableCookbook: string | null = null,
  groceries: GroceriesSection = "list",
  calendarAdds = true
): AccessoryPlan {
  const tab = tabOf(path);
  const add =
    recipe !== undefined
      ? recipeAction(recipe)
      : search
        ? null
        : tab === "groceries"
          ? groceriesAction(groceries)
          : tab === "calendar"
            ? calendarAdds
              ? PLAN_RECIPE
              : null
            : recipesAdd(path, lens, editableCookbook);

  return { add, capsule: hasTimers };
}

/** Whether the tab bar shows the accessory: not while hidden, nor on a side-bar window (`barItems`),
 * whose pages draw the action and timer as bar items, nor with nothing to hold. */
export const showsAccessory = (
  { add, capsule }: AccessoryPlan,
  hidden: boolean,
  barItems: boolean
) => !hidden && !barItems && (add !== null || capsule);

/** The action icon's size. */
export const ACTION_ICON = 22;
/** What an action's label needs beside it: the icon, the gap and 6 pt each side, clear of the capsule's curve. */
export const ACTION_CHROME = ACTION_ICON + 8 + 2 * 6;
