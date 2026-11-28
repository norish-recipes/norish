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
export type RowAccess = Pick<ReaderPermissions, "recipePolicy" | "householdId" | "recipeSharers">;

const DEFAULT_RECIPE_POLICY: RecipePermissionPolicy = {
  view: "household",
  edit: "household",
  delete: "household",
};

/** The sharers whose share still runs: one past its known expiry is over, server or not. */
const liveSharers = (sharers: SharingHousehold[], now = Date.now()) =>
  sharers.filter((sharer) => sharer.expiresAt === null || sharer.expiresAt.getTime() > now);

export function normalizePermissionsData(
  input: PermissionsData | null | undefined
): ReaderPermissions {
  return {
    recipePolicy: input?.recipePolicy ?? DEFAULT_RECIPE_POLICY,
    isAIEnabled: input?.isAIEnabled ?? false,
    canDrawImages: input?.canDrawImages ?? false,
    householdId: input?.householdId ?? null,
    recipeSharers: liveSharers(input?.recipeSharers ?? []),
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

/** What the Reader may do with one recipe or cookbook; while the server hasn't said, nothing. */
export type Rights = {
  /** Favourite, rate, plan or file it: the Reader's to use, not only seen through a share. */
  canUse: boolean;
  /** Change it or share it by link; a cookbook's recipes are added and taken out by this too. */
  canEdit: boolean;
  canDelete: boolean;
  /** The household sharing it with the Reader's, for its mark; null for anything else. */
  sharedFrom: SharingHousehold | null;
};

/** The Reader's rights over a row of `rowHouseholdId`; `access` undefined (not loaded) is none. */
export function selectRights(access: RowAccess | undefined, rowHouseholdId: string): Rights {
  const allows = (action: PolicyAction) =>
    access !== undefined && selectAllows(access, action, rowHouseholdId);
  const canUse = allows("use");

  return {
    canUse,
    canEdit: allows("edit"),
    canDelete: allows("delete"),
    sharedFrom: canUse
      ? null
      : (access?.recipeSharers.find((sharer) => sharer.id === rowHouseholdId) ?? null),
  };
}
