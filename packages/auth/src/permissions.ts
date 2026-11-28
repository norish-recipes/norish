import type { AIConfig, PolicyAction } from "@norish/config/zod/server-config";
import { policyAllows, ServerConfigKeys } from "@norish/config/zod/server-config";
import { recipeSharers, withSharers } from "@norish/db/repositories/recipes";
import { getConfig, getRecipePermissionPolicy } from "@norish/db/repositories/server-config";

export { getRecipePermissionPolicy };

export async function isAIEnabled(): Promise<boolean> {
  const aiConfig = await getConfig<AIConfig>(ServerConfigKeys.AI_CONFIG);

  return aiConfig?.enabled ?? false;
}

export type PermissionAction = PolicyAction;

/** Whether a reader in `readerHouseholdId` may act on a recipe or cookbook of `rowHouseholdId`;
 * only a view of another household's row reads the reader's Household Shares, unless given. */
export async function canAccessResource(
  action: PermissionAction,
  readerHouseholdId: string,
  rowHouseholdId: string,
  readerSharers?: readonly string[]
): Promise<boolean> {
  const sharers =
    action === "view" && rowHouseholdId !== readerHouseholdId
      ? (readerSharers ?? (await recipeSharers(readerHouseholdId)).map((sharer) => sharer.id))
      : [];

  return policyAllows(
    await getRecipePermissionPolicy(),
    action,
    readerHouseholdId,
    rowHouseholdId,
    sharers
  );
}

/** What a reader may do to a recipe or cookbook of `rowHouseholdId`: nothing at all (undefined,
 * it reads as missing) unless they may view it, then whether `action` is allowed. */
export async function resourceAccess(
  action: PermissionAction,
  readerHouseholdId: string,
  rowHouseholdId: string,
  readerSharers?: readonly string[]
): Promise<boolean | undefined> {
  if (!(await canAccessResource("view", readerHouseholdId, rowHouseholdId, readerSharers))) {
    return undefined;
  }

  return action === "view" || (await canAccessResource(action, readerHouseholdId, rowHouseholdId));
}

/** `resourceAccess` for rows of each of these households, the reader's shares read once. */
export async function resourceAccessOf(
  action: PermissionAction,
  readerHouseholdId: string,
  rowHouseholdIds: Iterable<string>
): Promise<Map<string, boolean | undefined>> {
  const households = [...new Set(rowHouseholdIds)];
  const { sharers } = households.some((id) => id !== readerHouseholdId)
    ? await withSharers({ householdId: readerHouseholdId })
    : { sharers: [] };

  return new Map(
    await Promise.all(
      households.map(
        async (id) => [id, await resourceAccess(action, readerHouseholdId, id, sharers)] as const
      )
    )
  );
}

export async function assertAIEnabled(): Promise<void> {
  const enabled = await isAIEnabled();

  if (!enabled) {
    throw new Error("AI features are disabled");
  }
}
