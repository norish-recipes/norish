import { recipeSharesWiden } from "@norish/config/zod/server-config";
import { getCookbookRow } from "@norish/db/repositories/cookbooks";
import { getHouseholdsSharedTo } from "@norish/db/repositories/household-shares";
import { getHouseholdIdForUser } from "@norish/db/repositories/households";
import { getPlannedItemHouseholdId } from "@norish/db/repositories/planned-items";
import { getRecipeHouseholdIds } from "@norish/db/repositories/recipes";
import { getRecipePermissionPolicy } from "@norish/shared-server/config/server-config-loader";

import type { PolicyTarget } from "./domain";

/** Who hears of an event about a household's recipes or cookbooks, under the policy at publish:
 * that household alone, or everyone. Only `acrossShares` takes an event past it. */
export async function policyAudience(householdId: string): Promise<PolicyTarget> {
  return { viewPolicy: (await getRecipePermissionPolicy()).view, householdId };
}

/** The households `householdId`'s live recipe shares reach: the reverse of `recipeSharers`. */
async function shareReceivers(householdId: string): Promise<string[]> {
  return recipeSharesWiden(await getRecipePermissionPolicy())
    ? await getHouseholdsSharedTo(householdId, "recipes")
    : [];
}

/** The one opt-in across a Household Share, for an event about a recipe's or cookbook's content
 * whose payload any receiving reader may read: its households hear it too (ADR-0045). */
export async function acrossShares(audience: PolicyTarget): Promise<PolicyTarget>;
export async function acrossShares(audience: PolicyTarget | null): Promise<PolicyTarget | null>;
export async function acrossShares(audience: PolicyTarget | null): Promise<PolicyTarget | null> {
  if (!audience) return null;
  const sharedWith = await shareReceivers(audience.householdId);

  return sharedWith.length > 0 ? { ...audience, sharedWith } : audience;
}

/** {@link acrossShares}'s receiving households alone, for a content event whose own household's
 * payload carries more than a receiving reader may read. */
export async function shareAudiences(householdId: string): Promise<PolicyTarget[]> {
  const receivers = await shareReceivers(householdId);

  return receivers.map((id) => ({ viewPolicy: "household", householdId: id }));
}

/** A recipe card as a receiving household reads it: no rating, its ratings being the sharing
 * household's own. */
export function sharedCard<R extends { averageRating?: number | null; ratingCount?: number }>(
  recipe: R
): R {
  return { ...recipe, averageRating: null, ratingCount: 0 };
}

/** A recipe's audience from the household its row is in now; null once it is gone. */
export async function recipeAudience(recipeId: string): Promise<PolicyTarget | null> {
  const householdId = (await getRecipeHouseholdIds([recipeId])).get(recipeId);

  return householdId ? policyAudience(householdId) : null;
}

/** A cookbook's audience from the household its row is in now; null once it is gone. */
export async function cookbookAudience(cookbookId: string): Promise<PolicyTarget | null> {
  const householdId = (await getCookbookRow(cookbookId))?.householdId;

  return householdId ? policyAudience(householdId) : null;
}

/** A plan's audience: only the household whose plan it is, whatever the policy. */
export function planAudience(householdId: string): PolicyTarget {
  return { viewPolicy: "household", householdId };
}

/** A plan entry's audience, from the household its row is in now; null once it is gone. */
export async function plannedItemAudience(itemId: string): Promise<PolicyTarget | null> {
  const householdId = await getPlannedItemHouseholdId(itemId);

  return householdId ? planAudience(householdId) : null;
}

/** For an account's event about nothing stored yet (an import pending or failed): its household now. */
export async function accountAudience(userId: string): Promise<PolicyTarget | null> {
  const householdId = await getHouseholdIdForUser(userId);

  return householdId ? policyAudience(householdId) : null;
}
