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
  /** The server reads grocery photos: the Pantry's shutter shows only then. */
  canReadPhotos: boolean;
  canReadPhrases: boolean;
  canTranscribe: boolean;
  /** AI is on and an image provider can draw: Generate shows only then. */
  canDrawImages: boolean;
  /** The Reader's household; null until the server has said. */
  householdId: string | null;
  /** The households sharing their recipes with the Reader's, by name. */
  recipeSharers: SharingHousehold[];
  /** The households sharing their meal plan with the Reader's, by name. */
  planSharers: SharingHousehold[];
  isServerAdmin: boolean;
};

/** What a recipe, cookbook or plan entry permission is decided by. */
export type RowAccess = Pick<
  ReaderPermissions,
  "recipePolicy" | "householdId" | "recipeSharers" | "planSharers"
>;

const DEFAULT_RECIPE_POLICY: RecipePermissionPolicy = {
  view: "household",
  edit: "household",
  delete: "household",
};

/** The sharers whose share runs by the device clock: only for when the server can't be asked. */
export const liveByClock = (sharers: SharingHousehold[], now = Date.now()) =>
  sharers.filter((sharer) => sharer.expiresAt === null || sharer.expiresAt.getTime() > now);

export function normalizePermissionsData(
  input: PermissionsData | null | undefined
): ReaderPermissions {
  return {
    recipePolicy: input?.recipePolicy ?? DEFAULT_RECIPE_POLICY,
    isAIEnabled: input?.isAIEnabled ?? false,
    canReadPhotos: input?.canReadPhotos ?? false,
    canReadPhrases: input?.canReadPhrases ?? false,
    canTranscribe: input?.canTranscribe ?? false,
    canDrawImages: input?.canDrawImages ?? false,
    householdId: input?.householdId ?? null,
    recipeSharers: input?.recipeSharers ?? [],
    planSharers: input?.planSharers ?? [],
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
  /** Open it at all: listed, or named by a shared plan; a page of a row it may not shows gone. */
  canView: boolean;
  /** Favourite, rate, plan or file it: the Reader's to use, not only seen through a share. */
  canUse: boolean;
  /** Change it or share it by link; a cookbook's recipes are added and taken out by this too. */
  canEdit: boolean;
  canDelete: boolean;
  /** The household sharing it with the Reader's, for its mark; null for anything else. */
  sharedFrom: SharingHousehold | null;
  /** In the Reader's Library and search: not a recipe only a shared plan shows. */
  listed: boolean;
  /** Seen through a Share Link: nothing to do with it but read it, groceries included. */
  readOnly: boolean;
};

/** The household sharing `householdId`'s recipes or plan with the Reader's; null for any other. */
const sharerOf = (access: RowAccess | undefined, householdId: string) =>
  [...(access?.recipeSharers ?? []), ...(access?.planSharers ?? [])].find(
    (sharer) => sharer.id === householdId
  ) ?? null;

/** The Reader's rights over a row of `rowHouseholdId`; `access` undefined (not loaded) is none.
 * A recipe a shared plan shows is marked with that plan's household. */
export function selectRights(access: RowAccess | undefined, rowHouseholdId: string): Rights {
  const allows = (action: PolicyAction) =>
    access !== undefined && selectAllows(access, action, rowHouseholdId);
  const canUse = allows("use");

  return {
    canView:
      access !== undefined &&
      (selectSees(access, rowHouseholdId) || selectPlanOnly(access, rowHouseholdId)),
    canUse,
    canEdit: allows("edit"),
    canDelete: allows("delete"),
    sharedFrom: canUse ? null : sharerOf(access, rowHouseholdId),
    listed: access !== undefined && selectSees(access, rowHouseholdId),
    readOnly: false,
  };
}

/** Whether the Reader views and lists rows of `householdId`: by the policy, or through a live
 * recipe share. A household sharing only its plan is not one (`selectPlanOnly`). */
export function selectSees(access: RowAccess, householdId: string): boolean {
  return (
    selectAllows(access, "view", householdId) ||
    access.recipeSharers.some((sharer) => sharer.id === householdId)
  );
}

/** Whether `householdId`'s recipes reach the Reader only through its shared plan: each opens by id
 * while an entry on that plan names it, and lists nowhere. */
export function selectPlanOnly(access: RowAccess, householdId: string): boolean {
  return (
    !selectSees(access, householdId) &&
    access.planSharers.some((sharer) => sharer.id === householdId)
  );
}

/** What the Reader may do with a plan entry, whatever the policy: change, move, delete or plan it
 * again only on their own household's plan. While the server hasn't said, nothing. */
export type EntryRights = {
  canChange: boolean;
  /** The household whose shared plan it is on, for its mark; null for the Reader's own. */
  sharedFrom: SharingHousehold | null;
};

export function selectEntryRights(
  access: RowAccess | undefined,
  entryHouseholdId: string
): EntryRights {
  const own = access?.householdId != null && access.householdId === entryHouseholdId;

  return {
    canChange: own,
    sharedFrom: own ? null : (access?.planSharers.find((s) => s.id === entryHouseholdId) ?? null),
  };
}
