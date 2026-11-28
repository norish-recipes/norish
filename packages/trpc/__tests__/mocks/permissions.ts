/**
 * Mock for @norish/auth/permissions. `canAccessResource` applies the real rule to `policy`,
 * so a router test sets the policy and the rows' households rather than an answer.
 */
import { vi } from "vitest";

import type { PolicyAction, RecipePermissionPolicy } from "@norish/config/zod/server-config";
import { DEFAULT_RECIPE_PERMISSION_POLICY, policyAllows } from "@norish/config/zod/server-config";

export const policy: RecipePermissionPolicy = { ...DEFAULT_RECIPE_PERMISSION_POLICY };
/** The households with a live recipe share to every reader, which view reaches. */
export const sharers: string[] = [];

export const canAccessResource = vi.fn(async (action: PolicyAction, reader: string, row: string) =>
  policyAllows(policy, action, reader, row, sharers)
);
export const getRecipePermissionPolicy = vi.fn(async () => ({ ...policy }));
export const resourceAccess = vi.fn(async (action: PolicyAction, reader: string, row: string) => {
  if (!(await canAccessResource("view", reader, row))) return undefined;

  return action === "view" || (await canAccessResource(action, reader, row));
});
export const resourceAccessOf = vi.fn(
  async (action: PolicyAction, reader: string, rows: Iterable<string>) =>
    new Map(
      await Promise.all(
        [...new Set(rows)].map(
          async (row) => [row, await resourceAccess(action, reader, row)] as const
        )
      )
    )
);
export const isAIEnabled = vi.fn().mockResolvedValue(true);
/** Refuses as the real one does, by what `isAIEnabled` is set to answer. */
export const assertAIEnabled = vi.fn(async () => {
  if (!(await isAIEnabled())) throw new Error("AI features are disabled");
});

export function resetPermissionsMocks() {
  Object.assign(policy, DEFAULT_RECIPE_PERMISSION_POLICY);
  sharers.length = 0;
  canAccessResource.mockClear();
  isAIEnabled.mockReset().mockResolvedValue(true);
}
