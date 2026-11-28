import { getCookbookRow } from "@norish/db/repositories/cookbooks";
import { getHouseholdsSharedTo } from "@norish/db/repositories/household-shares";
import { getHouseholdIdForUser } from "@norish/db/repositories/households";
import { getPlannedItemHouseholdId } from "@norish/db/repositories/planned-items";
import { getRecipeHouseholdIds } from "@norish/db/repositories/recipes";
import { getRecipePermissionPolicy } from "@norish/shared-server/config/server-config-loader";

import type { PolicyTarget } from "./domain";

/** Who hears of an event about a household's recipes or cookbooks, under the policy at publish:
 * the households its live recipe shares reach too, as they view it (`buildPolicyCondition`). */
export async function policyAudience(householdId: string): Promise<PolicyTarget> {
  const viewPolicy = (await getRecipePermissionPolicy()).view;

  const sharedWith =
    viewPolicy === "everyone" ? [] : await getHouseholdsSharedTo(householdId, "recipes");

  return { viewPolicy, householdId, ...(sharedWith.length > 0 ? { sharedWith } : {}) };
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

  // Nothing stored yet is nothing a Household Share opens: no household it shares with hears.
  return householdId ? { viewPolicy: (await getRecipePermissionPolicy()).view, householdId } : null;
}
