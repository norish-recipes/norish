import type { CopySource } from "@norish/db/repositories/share-link-copies";
import type { CopiedRecipe, RecipeToCopy } from "@norish/shared-server/archive/norish-copy";
import { getCookbookForViewer } from "@norish/db/repositories/cookbooks";
import { dashboardRecipe } from "@norish/db/repositories/recipes";
import { announceUsableRecipe } from "@norish/queue/enrichment/announce";
import {
  copyCookbookToHousehold,
  copyRecipesToHousehold,
} from "@norish/shared-server/archive/norish-copy";
import { acrossShares, policyAudience } from "@norish/shared-server/realtime/audience";
import { recipes } from "@norish/shared-server/realtime/recipes";

import type { AuthedProcedureContext } from "../../middleware";
import { afterCommit } from "../../after-commit";
import { viewerOf } from "../../middleware";
import { emitCookbookEvent } from "../cookbooks/helpers";

type SaveContext = Pick<AuthedProcedureContext, "user" | "householdId">;

/** The reader's household hears its new recipes as it hears any, and they enter the automatic
 * flow an import's do; the sharing household hears nothing. */
async function announceCopies(ctx: SaveContext, copied: CopiedRecipe[]) {
  const inserted = copied.flatMap((copy) => (copy.inserted ? [copy.inserted] : []));

  if (inserted.length === 0) return;
  await afterCommit(ctx, "announcing saved copies", async () => {
    const landed = await Promise.all(inserted.map(({ recipeId }) => dashboardRecipe(recipeId)));

    void recipes.publish(
      "recipeBatchCreated",
      { recipes: landed.flatMap((recipe) => (recipe ? [recipe] : [])) },
      await acrossShares(await policyAudience(ctx.householdId))
    );
    for (const created of inserted) {
      await announceUsableRecipe(created, { userId: ctx.user.id, householdId: ctx.householdId });
    }
  });
}

/** Saves the reader's household's copy of each recipe the reader may read; answers each one's. */
export async function saveRecipeCopies(
  ctx: SaveContext,
  sources: RecipeToCopy[]
): Promise<CopiedRecipe[]> {
  const copied = await copyRecipesToHousehold(viewerOf(ctx), sources);

  await announceCopies(ctx, copied);

  return copied;
}

/** Saves the reader's household's copy of a cookbook read through `source`, with its recipes now. */
export async function saveCookbookCopy(
  ctx: SaveContext,
  cookbook: { id: string; title: string; image: string | null },
  source: CopySource,
  recipeIds: string[]
): Promise<string> {
  const copy = await copyCookbookToHousehold(viewerOf(ctx), cookbook, source, recipeIds);

  await announceCopies(ctx, copy.recipes);
  if (!copy.created) return copy.cookbookId;
  await afterCommit(ctx, "announcing a saved cookbook", async () => {
    const audience = await acrossShares(await policyAudience(ctx.householdId));
    const summary = await getCookbookForViewer(viewerOf(ctx), copy.cookbookId);

    if (summary) await emitCookbookEvent(audience, "created", { cookbook: summary });
    await emitCookbookEvent(audience, "membershipChanged", {
      cookbookId: copy.cookbookId,
      recipeIds: copy.recipes.map((recipe) => recipe.recipeId),
      isMember: true,
    });
  });

  return copy.cookbookId;
}
