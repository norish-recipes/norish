import type { inferRouterOutputs } from "@trpc/server";

import type { PolicyAction, RecipePermissionPolicy } from "@norish/config/zod/server-config";
import type { AppRouter } from "@norish/trpc/client";
import { policyAllows } from "@norish/config/zod/server-config";

export type PermissionsData = inferRouterOutputs<AppRouter>["permissions"]["get"];

/** A household whose recipes and cookbooks the Reader views through a live Household Share. */
export type SharingHousehold = PermissionsData["recipeSharers"][number];

/** What the Reader may do, with conservative defaults where the server hasn't said. */
export type ReaderPermissions = {
  recipePolicy: RecipePermissionPolicy;
  isAIEnabled: boolean;
  /** AI is on and an image provider can draw: Generate shows only then. */
  canDrawImages: boolean;
  /** The Reader's household; null until the server has said. */
  householdId: string | null;
  /** The households sharing their recipes with the Reader's, by name. */
  recipeSharers: SharingHousehold[];
  isServerAdmin: boolean;
};

/** What a recipe or cookbook permission is decided by. */
type RowAccess = Pick<ReaderPermissions, "recipePolicy" | "householdId" | "recipeSharers">;

const DEFAULT_RECIPE_POLICY: RecipePermissionPolicy = {
  view: "household",
  edit: "household",
  delete: "household",
};

export function normalizePermissionsData(
  input: PermissionsData | null | undefined
): ReaderPermissions {
  return {
    recipePolicy: input?.recipePolicy ?? DEFAULT_RECIPE_POLICY,
    isAIEnabled: input?.isAIEnabled ?? false,
    canDrawImages: input?.canDrawImages ?? false,
    householdId: input?.householdId ?? null,
    recipeSharers: input?.recipeSharers ?? [],
    isServerAdmin: input?.isServerAdmin ?? false,
  };
}

/** The server's rule (`policyAllows`) for a row of `rowHouseholdId`; no answer yet is no. */
export function selectAllows(permissions: RowAccess, action: PolicyAction, rowHouseholdId: string) {
  return (
    permissions.householdId !== null &&
    policyAllows(
      permissions.recipePolicy,
      action,
      permissions.householdId,
      rowHouseholdId,
      permissions.recipeSharers.map((sharer) => sharer.id)
    )
  );
}

/** The household a row of `rowHouseholdId` is shared from: one the Reader views only through a
 * Household Share, so reads and may save, never favourite, rate, plan, file or link. */
export function selectSharedFrom(
  permissions: RowAccess,
  rowHouseholdId: string
): SharingHousehold | null {
  if (permissions.householdId === null || selectAllows(permissions, "use", rowHouseholdId)) {
    return null;
  }

  return permissions.recipeSharers.find((sharer) => sharer.id === rowHouseholdId) ?? null;
}
