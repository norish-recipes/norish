import type { ShownLink } from "@norish/shared-react/recipes";

/** Each tab's path and the routes its stack presents, as Expo Router's typed hrefs. The tab bar
 * tells the tab by its path; screens and accessories push these. */
export const TAB_ROUTES = {
  recipes: {
    root: "/",
    recipe: "/recipe/[id]",
    cook: "/recipe/[id]/cook",
    servings: "/recipe/[id]/servings",
    edit: "/recipe/[id]/edit",
    share: "/recipe/[id]/share",
    viewer: "/recipe/[id]/viewer",
    cookbook: "/cookbook/[id]",
    newCookbook: "/new-cookbook",
    planRecipe: "/plan-recipe",
    move: "/move",
    addToGroceries: "/add-to-groceries",
    cookbookAddRecipes: "/cookbook-add-recipes",
  },
  groceries: {
    root: "/groceries",
    add: "/groceries/add",
    stores: "/groceries/stores",
    pantryAdd: "/groceries/pantry-add",
    pantryEntry: "/groceries/pantry-entry",
    pantryScan: "/groceries/pantry-scan",
    food: "/groceries/food",
    plannedMeals: "/groceries/planned-meals",
  },
  calendar: {
    root: "/calendar",
    item: "/calendar/item",
    planRecipe: "/calendar/plan-recipe",
    addToGroceries: "/calendar/add-to-groceries",
    share: "/calendar/share",
    plannedMeals: "/calendar/planned-meals",
  },
} as const;

/** An Add to groceries a tab's stack presents. */
export type AddToGroceriesRoute =
  typeof TAB_ROUTES.recipes.addToGroceries | typeof TAB_ROUTES.calendar.addToGroceries;

/** A shared plan's recipe, read-only, opened from its entry for Add to plan. */
export const sharedEntryRoute = (recipeId: string, entryId: string) =>
  ({ pathname: TAB_ROUTES.recipes.recipe, params: { id: recipeId, entry: entryId } }) as const;

/** The calendar opened on a day (`YYYY-MM-DD`). */
export const calendarDayRoute = (day: string) =>
  ({ pathname: TAB_ROUTES.calendar.root, params: { day } }) as const;

/** A recipe's page, or one of the routes its own stack presents. */
export const recipeRoute = (
  id: string,
  route: "recipe" | "servings" | "edit" | "share" = "recipe",
  /** A Planned Meal's, which the page starts at. */
  servings?: number
) =>
  ({
    pathname: TAB_ROUTES.recipes[route],
    params: { id, ...(servings ? { servings } : {}) },
  }) as const;

/** The recipe whose page, or a route its stack presents, `path` is: `recipeRoute` read back. */
export const recipeIdOf = (path: string) => /^\/recipe\/([^/]+)(?:\/|$)/.exec(path)?.[1];

/** A cookbook's page. */
export const cookbookRoute = (id: string) =>
  ({ pathname: TAB_ROUTES.recipes.cookbook, params: { id } }) as const;

/** The cookbook whose page `path` is: `cookbookRoute` read back. */
export const cookbookIdOf = (path: string) => /^\/cookbook\/([^/]+)$/.exec(path)?.[1];

/** Whose photos the viewer shows: the page's step by `order`, or cook mode's by `stepNumber`. */
export type ViewerStep = { order: number } | { stepNumber: number };

/** The viewer route's own params: `step` names a page step, `cook` a cook-mode step. */
export type ViewerParams = { start?: string; step?: string; cook?: string };

const viewerParams = (start: number, step?: ViewerStep) => ({
  start: String(start),
  ...(step === undefined
    ? {}
    : "order" in step
      ? { step: String(step.order) }
      : { cook: String(step.stepNumber) }),
});

/** The full-screen media viewer: the hero's items, or one step's photos, from `start`. */
export const mediaViewerRoute = (recipeId: string, start: number, step?: ViewerStep) =>
  ({
    pathname: TAB_ROUTES.recipes.viewer,
    params: { id: recipeId, ...viewerParams(start, step) },
  }) as const;

/** The routes a Share Link's recipe page presents, for the link itself and a cookbook's recipe. */
const SHARED_PAGE_ROUTES = {
  viewer: { link: "/share/[token]/viewer", recipe: "/share/[token]/recipes/[recipeId]/viewer" },
  servings: {
    link: "/share/[token]/servings",
    recipe: "/share/[token]/recipes/[recipeId]/servings",
  },
} as const;

/** A route a Share Link's recipe page presents, under the same link and server. */
function sharedPageRoute(
  { token, recipeId, server }: ShownLink,
  route: keyof typeof SHARED_PAGE_ROUTES,
  params: Record<string, string> = {}
) {
  return recipeId
    ? ({
        pathname: SHARED_PAGE_ROUTES[route].recipe,
        params: { token, recipeId, server, ...params },
      } as const)
    : ({ pathname: SHARED_PAGE_ROUTES[route].link, params: { token, server, ...params } } as const);
}

/** Where a recipe page's viewer and Servings sheet open: its own stack's routes, or a Share Link's. */
export function recipePageRoutes(recipeId: string, link: ShownLink | null) {
  return link
    ? {
        viewer: (start: number, step?: ViewerStep) =>
          sharedPageRoute(link, "viewer", viewerParams(start, step)),
        servings: sharedPageRoute(link, "servings"),
      }
    : {
        viewer: (start: number, step?: ViewerStep) => mediaViewerRoute(recipeId, start, step),
        servings: recipeRoute(recipeId, "servings"),
      };
}

/** `mediaViewerRoute`'s params read back: where to start, and the step, none for the hero. */
export function viewerParamsOf({ start, step, cook }: ViewerParams) {
  const viewerStep: ViewerStep | undefined =
    step !== undefined
      ? { order: Number(step) }
      : cook !== undefined
        ? { stepNumber: Number(cook) }
        : undefined;

  return { start: Number(start) || 0, step: viewerStep };
}

/** Cook mode, on the timer's step when a notification or the Live Activity opens it. */
export const cookModeRoute = (recipeId: string, step?: number) =>
  ({
    pathname: TAB_ROUTES.recipes.cook,
    params: step === undefined ? { id: recipeId } : { id: recipeId, step: String(step) },
  }) as const;

/** The step cook mode opens on from its `step` param: the first for a timer with none. */
export const cookStepOf = (step?: string) => Number(step ?? 0) || 0;

/** The Add to groceries route; a page passes the servings it shows, a card leaves them to the recipe. */
export function addToGroceriesRoute(recipeId: string, servings?: number) {
  return {
    pathname: TAB_ROUTES.recipes.addToGroceries,
    params: servings === undefined ? { recipeId } : { recipeId, servings: String(servings) },
  };
}
