import { adminRouter } from "./routers/admin";
import { archive } from "./routers/archive";
import { caldavRouter, caldavSubscriptions } from "./routers/caldav";
import { calendarRouter } from "./routers/calendar";
import { configRouter } from "./routers/config";
import { cookbookImportRouter } from "./routers/cookbook-import";
import { cookbooksRouter } from "./routers/cookbooks";
import { favoritesRouter } from "./routers/favorites";
import { groceriesRouter } from "./routers/groceries";
import { householdSharesRouter } from "./routers/household-shares";
import { householdsAppRouter } from "./routers/households";
import { ingredientsRouter } from "./routers/ingredients";
import { libraryRouter } from "./routers/library";
import { listsRouter } from "./routers/lists";
import { pantryRouter } from "./routers/pantry";
import { permissionsRouter } from "./routers/permissions";
import { ratingsRouter } from "./routers/ratings";
import { recipesRouter } from "./routers/recipes";
import { shareLinksRouter } from "./routers/share-links";
import { siteAuthTokensRouter } from "./routers/site-auth-tokens";
import { storesRouter } from "./routers/stores";
import { userRouter } from "./routers/user";
import { router } from "./trpc";

export const appRouter = router({
  groceries: groceriesRouter,
  calendar: calendarRouter,
  recipes: recipesRouter,
  cookbooks: cookbooksRouter,
  library: libraryRouter,
  lists: listsRouter,
  permissions: permissionsRouter,
  admin: adminRouter,
  households: householdsAppRouter,
  householdShares: householdSharesRouter,
  user: userRouter,
  caldav: caldavRouter,
  caldavSubscriptions: caldavSubscriptions,
  config: configRouter,
  archive,
  cookbookImport: cookbookImportRouter,
  favorites: favoritesRouter,
  ratings: ratingsRouter,
  stores: storesRouter,
  pantry: pantryRouter,
  ingredients: ingredientsRouter,
  siteAuthTokens: siteAuthTokensRouter,
  shareLinks: shareLinksRouter,
});

// Export type definition of API
export type AppRouter = typeof appRouter;
