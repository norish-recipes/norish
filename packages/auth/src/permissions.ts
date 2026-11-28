import type { AIConfig, PolicyAction } from "@norish/config/zod/server-config";
import { policyAllows, ServerConfigKeys } from "@norish/config/zod/server-config";
import { recipeSharers } from "@norish/db/repositories/recipes";
import { getConfig, getRecipePermissionPolicy } from "@norish/db/repositories/server-config";

export { getRecipePermissionPolicy };

export async function isAIEnabled(): Promise<boolean> {
  const aiConfig = await getConfig<AIConfig>(ServerConfigKeys.AI_CONFIG);

  return aiConfig?.enabled ?? false;
}

export type PermissionAction = PolicyAction;

/** Whether a reader in `readerHouseholdId` may act on a recipe or cookbook of `rowHouseholdId`;
 * view reads the reader's Household Shares only for a row the policy alone does not reach. */
export async function canAccessResource(
  action: PermissionAction,
  readerHouseholdId: string,
  rowHouseholdId: string
): Promise<boolean> {
  const policy = await getRecipePermissionPolicy();

  if (policyAllows(policy, action, readerHouseholdId, rowHouseholdId)) return true;
  if (action !== "view") return false;
  const sharers = (await recipeSharers(readerHouseholdId)).map((sharer) => sharer.id);

  return policyAllows(policy, action, readerHouseholdId, rowHouseholdId, sharers);
}

/** What a reader may do to a recipe or cookbook of `rowHouseholdId`: nothing at all (undefined,
 * it reads as missing) unless they may view it, then whether `action` is allowed. */
export async function resourceAccess(
  action: PermissionAction,
  readerHouseholdId: string,
  rowHouseholdId: string
): Promise<boolean | undefined> {
  if (!(await canAccessResource("view", readerHouseholdId, rowHouseholdId))) return undefined;

  return action === "view" || (await canAccessResource(action, readerHouseholdId, rowHouseholdId));
}

export async function assertAIEnabled(): Promise<void> {
  const enabled = await isAIEnabled();

  if (!enabled) {
    throw new Error("AI features are disabled");
  }
}
