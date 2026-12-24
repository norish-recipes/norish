import type { RecipePermissionPolicy } from "@norish/config/zod/server-config";
import { isUserServerAdmin } from "@norish/db";
import { getHouseholdsSharingWith } from "@norish/db/repositories/household-shares";
import { recipeSharers } from "@norish/db/repositories/recipes";
import {
  getRecipePermissionPolicy,
  isAIEnabled,
  isImageGenerationConfigured,
} from "@norish/shared-server/config/server-config-loader";
import { trpcLogger as log } from "@norish/shared-server/logger";

import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";

const get = authedProcedure.query(async ({ ctx }) => {
  log.debug({ userId: ctx.user.id }, "Getting permissions");

  const [recipePolicy, aiEnabled, imageConfigured, serverAdmin, sharers, planSharers] =
    await Promise.all([
      getRecipePermissionPolicy() as Promise<RecipePermissionPolicy>,
      isAIEnabled(),
      isImageGenerationConfigured(),
      isUserServerAdmin(ctx.user.id),
      recipeSharers(ctx.householdId),
      getHouseholdsSharingWith(ctx.householdId, "mealPlan"),
    ]);

  return {
    recipePolicy,
    isAIEnabled: aiEnabled,
    // AI on, on a server that has `pantry.readPhoto`; an older one answers no such field.
    canReadPhotos: aiEnabled,
    // AI on and an image provider configured: Ingredient Icons can be drawn.
    canDrawImages: aiEnabled && imageConfigured,
    householdId: ctx.householdId,
    // The households whose recipes the reader views through a live Household Share, by name.
    recipeSharers: sharers,
    // The households whose meal plan the reader views through a live Household Share, by name.
    planSharers,
    // Instance rights only (the admin area, AI keys); recipes follow the policy like anyone's.
    isServerAdmin: serverAdmin,
  };
});

export const permissionsProcedures = router({
  get,
});
