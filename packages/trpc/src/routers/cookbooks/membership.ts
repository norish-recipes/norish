import { z } from "zod";

import type { FilterMode, SortOrder } from "@norish/shared/contracts";
import {
  addRecipesToCookbook,
  listCookbookMemberIds,
  listCookbooksForRecipe,
  listEditableCookbooks,
  removeRecipesFromCookbook,
} from "@norish/db/repositories/cookbooks";
import { listRecipes } from "@norish/db/repositories/recipes";
import { lineReadingsOf } from "@norish/shared-server/ingredients/line-readings";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { acrossShares, cookbookAudience } from "@norish/shared-server/realtime/audience";
import {
  CookbookForRecipeInputSchema,
  CookbookMemberIdsInputSchema,
  CookbookMembershipInputSchema,
  CookbookRecipesInputSchema,
  CookbookSummarySchema,
  RecipeListResultSchema,
} from "@norish/shared/contracts/zod";
import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { authedProcedure, viewerOf } from "../../middleware";
import { router } from "../../trpc";
import { assertRecipeAccess, recipeAccess, refuseUnlessAllowed } from "../recipes/helpers";
import { assertCookbookAccess, emitCookbookEvent } from "./helpers";

/**
 * File recipes into a cookbook, or take them out again, in one call.
 *
 * The rule is use of the recipe and edit on the cookbook, and it looks like
 * a permission bug until you know it was chosen: membership is a fact about
 * the cookbook, not about the recipe, so a reader can collect a recipe they
 * could not edit. Requiring edit on both would leave someone browsing
 * hundreds of recipes on a default instance able to file almost none of them
 * (ADR-0027).
 *
 * The recipe row is never written: no version bump, no notification, no
 * realtime event on the recipe. Being collected is not an edit.
 */
const setMembership = authedProcedure
  .input(CookbookMembershipInputSchema)
  .mutation(async ({ ctx, input }) => {
    // Filing needs use of each recipe, or nothing is filed; taking out needs only the cookbook.
    if (input.isMember) {
      const access = await recipeAccess(ctx, input.recipeIds, "use");

      for (const recipeId of input.recipeIds) refuseUnlessAllowed(access.get(recipeId), "recipe");
    }
    await assertCookbookAccess(ctx, input.cookbookId, "edit");
    const { recipeIds } = input;

    if (input.isMember) {
      // Idempotent by the unique pair, so a double tap changes nothing.
      await addRecipesToCookbook(input.cookbookId, recipeIds);
    } else {
      await removeRecipesFromCookbook(input.cookbookId, recipeIds);
    }

    log.info(
      {
        userId: ctx.user.id,
        cookbookId: input.cookbookId,
        count: recipeIds.length,
        isMember: input.isMember,
      },
      input.isMember ? "Recipes filed into cookbook" : "Recipes removed from cookbook"
    );

    if (recipeIds.length > 0) {
      const audience = await acrossShares(await cookbookAudience(input.cookbookId));

      await emitCookbookEvent(audience, "membershipChanged", {
        cookbookId: input.cookbookId,
        recipeIds,
        isMember: input.isMember,
      });
    }

    return { cookbookId: input.cookbookId, recipeIds, isMember: input.isMember };
  });

/** The cookbooks a recipe is in, as its own page lists them. */
const forRecipe = authedProcedure
  .input(CookbookForRecipeInputSchema)
  .output(z.array(CookbookSummarySchema))
  .query(async ({ ctx, input }) => {
    await assertRecipeAccess(ctx, input.recipeId, "view");

    return listCookbooksForRecipe(viewerOf(ctx), input.recipeId);
  });

/**
 * Every cookbook the reader may edit — the membership panel's list.
 *
 * Not scoped to a recipe: the answer is the same whatever is being filed, so
 * one read serves every recipe page and the Warm Set has one thing to
 * guarantee rather than one per recipe (ADR-0009). Which of them already hold
 * a given recipe comes from `forRecipe`.
 */
const editable = authedProcedure
  .output(z.array(CookbookSummarySchema))
  .query(async ({ ctx }) => listEditableCookbooks(viewerOf(ctx)));

/**
 * A cookbook's members, paged through the recipe list itself.
 *
 * Reusing `listRecipes` is the point: the members answer the same view policy
 * condition the Library applies, so the count on the card and the list on the
 * page agree by construction, and a large cookbook stays usable under the
 * reader's own search and filters (ADR-0027).
 */
const recipes = authedProcedure
  .input(CookbookRecipesInputSchema)
  .output(RecipeListResultSchema)
  .query(async ({ ctx, input }) => {
    // Seeing a cookbook is enough to browse it; the members filter themselves.
    await assertCookbookAccess(ctx, input.cookbookId, "view");

    const result = await listRecipes(
      viewerOf(ctx),
      input.limit,
      input.cursor,
      input.search,
      input.searchFields,
      input.tags,
      input.filterMode as FilterMode,
      input.sortMode as SortOrder,
      input.minRating,
      input.maxCookingTime,
      input.categories,
      {
        cookbookId: input.cookbookId,
        favoritesOnly: input.favoritesOnly,
        pantryDate: input.pantryOnly
          ? (input.today ?? dateInTimeZone(new Date(), ctx.readerTimeZone))
          : undefined,
        lineReadings: input.pantryOnly
          ? await lineReadingsOf(ctx.householdId, { of: "cookbook", id: input.cookbookId })
          : undefined,
      }
    );

    return {
      recipes: result.recipes,
      total: result.total,
      nextCursor: input.cursor + input.limit < result.total ? input.cursor + input.limit : null,
    };
  });

/**
 * Which recipes this cookbook holds, as ids.
 *
 * Seeing a cookbook is enough: this says nothing a reader could not learn by
 * opening it, and the member list they would open is already filtered by the
 * recipe view policy. Ids rather than rows because the one caller — filling a
 * cookbook in bulk — only needs to know what is already in there, and needs
 * that for the whole cookbook rather than for a page of it.
 */
const memberIds = authedProcedure
  .input(CookbookMemberIdsInputSchema)
  .output(z.array(z.string()))
  .query(async ({ ctx, input }) => {
    await assertCookbookAccess(ctx, input.cookbookId, "view");

    return listCookbookMemberIds(viewerOf(ctx), input.cookbookId);
  });

export const cookbookMembershipProcedures = router({
  setMembership,
  forRecipe,
  editable,
  memberIds,
  recipes,
});
