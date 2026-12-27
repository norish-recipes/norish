import { randomInt } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type {
  HouseholdDto,
  HouseholdUserDto,
  HouseholdWithUsersNamesDto,
} from "@norish/shared/contracts/dto/household";
import type { JoinRefusal } from "@norish/shared/lib/join-refusals";
import { db } from "@norish/db/drizzle";
import {
  cookbooks,
  households,
  householdUsers,
  plannedItems,
  recipes,
  users,
} from "@norish/db/schema";
import {
  HouseholdSelectBaseSchema,
  HouseholdUserSelectBaseSchema,
  HouseholdWithUsersNamesSchema,
} from "@norish/shared/contracts/zod/household";

import type { HouseholdShareRow } from "./household-shares";
import type { MutationOutcome } from "./mutation-outcomes";
import type { RemovedShareLink } from "./share-link-helpers";
import { isConstraintViolation } from "./constraint-violation";
import { lockListsPlanning } from "./grocery-list-lock";
import { carryRecipeFoodsTx } from "./household-catalogue";
import {
  householdIdIn,
  lockedTransaction,
  lockHouseholdOf,
  lockHouseholds,
  MOVED,
  retryWhileMoved,
} from "./household-locks";
import { mergeHouseholdTx } from "./household-merge";
import { removeHouseholdSharesTx } from "./household-shares";
import { listHouseholdIconFiles } from "./ingredient-icons";
import { lockTree } from "./ingredient-tree-lock";
import { carryRecipeEntriesTx } from "./list-entries";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { turnPlannedRecipesIntoNotes } from "./planned-items";
import { getUsersByIds } from "./users";

export { MOVED_ATTEMPTS } from "./household-locks";

export async function getUsersByHouseholdId(householdId: string): Promise<HouseholdUserDto[]> {
  const rows = await db.query.householdUsers.findMany({
    where: eq(householdUsers.householdId, householdId),
  });

  return rows;
}

/** What the sign-up trigger names a household of one (migration 0088), and what claim instances keep. */
export const NEW_HOUSEHOLD_NAME = "My household";

const JOIN_CODE_LIFETIME_MS = 60 * 1000;

/** The account's household; null only for an account that no longer exists. */
export async function getHouseholdIdForUser(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ householdId: householdUsers.householdId })
    .from(householdUsers)
    .where(eq(householdUsers.userId, userId));

  return row?.householdId ?? null;
}

export async function isHouseholdMember(householdId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ userId: householdUsers.userId })
    .from(householdUsers)
    .where(and(eq(householdUsers.householdId, householdId), eq(householdUsers.userId, userId)))
    .limit(1);

  return rows.length > 0;
}

export async function getHouseholdById(id: string): Promise<HouseholdDto | null> {
  const rows = await db.select().from(households).where(eq(households.id, id)).limit(1);
  const parsed = HouseholdSelectBaseSchema.safeParse(rows[0]);

  return parsed.success ? parsed.data : null;
}

/**
 * Get the single household for a user
 * Users are only allowed to be in one household at a time
 */
export async function getHouseholdForUser(
  userId: string
): Promise<HouseholdWithUsersNamesDto | null> {
  const rows = await db.query.householdUsers.findFirst({
    where: eq(householdUsers.userId, userId),
    columns: { householdId: true },
    with: {
      household: {
        columns: {
          id: true,
          name: true,
          adminUserId: true,
          version: true,
          createdAt: true,
          updatedAt: true,
          joinCode: true,
          joinCodeExpiresAt: true,
        },
        with: {
          users: {
            columns: { userId: true, version: true },
          },
        },
      },
    },
  });

  if (!rows?.household) return null;

  const h = rows.household;
  const members = (h.users ?? []) as Array<{ userId: string; version: number }>;
  const allUserIds = members.map((m) => m.userId);

  const usersRows = await getUsersByIds(allUserIds);

  const idToName = new Map(usersRows.map((u) => [u.id, u.name]));

  const mapped = {
    id: h.id,
    name: h.name,
    adminUserId: h.adminUserId,
    version: h.version,
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
    joinCode: h.joinCode,
    joinCodeExpiresAt: h.joinCodeExpiresAt,
    users: members.map((member) => ({
      id: member.userId,
      name: idToName.get(member.userId) ?? null,
      isAdmin: member.userId === h.adminUserId,
      version: member.version,
    })),
  };

  const parsed = HouseholdWithUsersNamesSchema.safeParse(mapped);

  if (!parsed.success) throw new Error("Failed to parse household for user");

  return parsed.data;
}

async function insertHouseholdOfOne(
  tx: DbTransaction,
  userId: string,
  name: string
): Promise<HouseholdDto> {
  // No join code, as sign-up makes one: generating it here would query the pool under the lock.
  const [row] = await tx.insert(households).values({ name, adminUserId: userId }).returning();

  await tx.insert(householdUsers).values({ householdId: row!.id, userId });

  return HouseholdSelectBaseSchema.parse(row);
}

/** Longest-standing first. */
async function memberIdsIn(tx: DbTransaction, householdId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: householdUsers.userId })
    .from(householdUsers)
    .where(eq(householdUsers.householdId, householdId))
    .orderBy(householdUsers.createdAt, householdUsers.userId);

  return rows.map((row) => row.userId);
}

/** The recipes and cookbooks a move took from one household to another, and whether plan entries
 * went too (a merge moves them). */
export type MovedContent = {
  from: string;
  to: string;
  recipeIds: string[];
  cookbookIds: string[];
  planEntries: boolean;
};

/** What `householdId` holds now: after a move, what the move brought it. */
async function contentIn(tx: DbTransaction, householdId: string) {
  const [recipeRows, cookbookRows, planRows] = await Promise.all([
    tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.householdId, householdId)),
    tx.select({ id: cookbooks.id }).from(cookbooks).where(eq(cookbooks.householdId, householdId)),
    tx
      .select({ id: plannedItems.id })
      .from(plannedItems)
      .where(eq(plannedItems.householdId, householdId))
      .limit(1),
  ]);

  return {
    recipeIds: recipeRows.map((r) => r.id),
    cookbookIds: cookbookRows.map((c) => c.id),
    planEntries: planRows.length > 0,
  };
}

type MovedOutcome = MutationOutcome<{
  household: HouseholdDto;
  memberIds: string[];
  moved: MovedContent;
}>;

/**
 * Takes a member out of a household and into a new household of one called `name`, in one
 * transaction under the household's lock. `memberIds` are who stays. Pass `removedBy` for the admin's removal.
 */
export async function moveToHouseholdOfOne(
  householdId: string,
  userId: string,
  name: string,
  { version, removedBy }: { version?: number; removedBy?: string } = {}
): Promise<MovedOutcome> {
  return await lockedTransaction(async (tx) => {
    await lockTree(tx);
    const [household] = await lockHouseholds(tx, [householdId]);

    if (!household) return staleOutcome();
    if (removedBy !== undefined && household.adminUserId !== removedBy) {
      throw new Error("Only the household admin can kick members");
    }
    if (household.adminUserId === userId) {
      throw new Error("The household admin hands the role on before leaving");
    }
    const memberIds = (await memberIdsIn(tx, householdId)).filter((id) => id !== userId);

    if (memberIds.length === 0) {
      throw new Error("The last member cannot leave their household");
    }

    const whereConditions = [
      eq(householdUsers.householdId, householdId),
      eq(householdUsers.userId, userId),
    ];

    if (version) {
      whereConditions.push(eq(householdUsers.version, version));
    }

    const deletedMembership = await tx
      .delete(householdUsers)
      .where(and(...whereConditions))
      .returning({ userId: householdUsers.userId });

    if (deletedMembership.length === 0) {
      return staleOutcome();
    }

    const ofOne = await insertHouseholdOfOne(tx, userId, name);

    // The triggers moved the recipes and cookbooks; what they carry of the old household follows.
    await carryRecipeEntriesTx(tx, ofOne.id);
    await carryRecipeFoodsTx(tx, ofOne.id);
    const moved = { from: householdId, to: ofOne.id, ...(await contentIn(tx, ofOne.id)) };

    return appliedOutcome({ household: ofOne, memberIds, moved });
  });
}

type JoinHouseholdOutcome =
  | {
      joined: HouseholdUserDto;
      leftHouseholdId: string;
      memberIds: string[];
      /** The shares the merged household gave or received, gone with it. */
      removedShares: HouseholdShareRow[];
      moved: MovedContent;
    }
  | { refused: Exclude<JoinRefusal, "limited"> };

/** Moves an account into another household, merging the household of one it leaves into it; with
 * `name`, only while the household still carries it. Refused from a shared household. */
export async function joinHousehold(
  userId: string,
  target: { householdId: string; name?: string } | { joinCode: string }
): Promise<JoinHouseholdOutcome> {
  try {
    return await joinOnce(userId, target);
  } catch (error) {
    // Renamed into the joiner's way on every attempt: refused, nothing changed.
    if (isConstraintViolation(error, "23505")) return { refused: "busy" };
    throw error;
  }
}

async function joinOnce(
  userId: string,
  target: { householdId: string; name?: string } | { joinCode: string }
): Promise<JoinHouseholdOutcome> {
  return await retryWhileMoved(
    { refused: "shared" } as const,
    async (tx) => {
      await lockTree(tx);
      const current = await householdIdIn(tx, userId);

      if (!current) throw new Error("Account has no household");

      const householdId =
        "householdId" in target
          ? target.householdId
          : await householdIdForCode(tx, target.joinCode);

      if (!householdId) return { refused: "gone" };
      if (current === householdId) return { refused: "already-member" };

      const locked = await lockHouseholds(tx, [current, householdId]);
      const household = locked.find((h) => h.id === householdId);

      if (!household) return { refused: "gone" };
      // Read again under the lock, so a code rotated or expired, or a rename, admits nobody.
      if ("name" in target && target.name !== undefined) {
        const [named] = await tx
          .select({ id: households.id })
          .from(households)
          .where(and(eq(households.id, householdId), householdNamed(target.name)));

        if (!named) return { refused: "gone" };
      }
      if ("joinCode" in target) {
        if (household.joinCode !== target.joinCode) return { refused: "gone" };
        if (household.joinCodeExpiresAt && household.joinCodeExpiresAt <= new Date()) {
          return { refused: "expired" };
        }
      }
      // Every move of this account locks its household first, so this read is now stable.
      if ((await householdIdIn(tx, userId)) !== current) return MOVED;
      if ((await memberIdsIn(tx, current)).length > 1) return { refused: "shared" };

      const memberIds = await memberIdsIn(tx, householdId);
      const moved = { from: current, to: householdId, ...(await contentIn(tx, current)) };

      await tx.delete(householdUsers).where(eq(householdUsers.userId, userId));
      const [row] = await tx.insert(householdUsers).values({ householdId, userId }).returning();

      // The triggers moved the recipes and cookbooks; the rest goes before the emptied household.
      await mergeHouseholdTx(tx, current, householdId);
      const removedShares = await removeHouseholdSharesTx(tx, current);

      await tx.delete(households).where(eq(households.id, current));
      // A code works once: expired with the join, under the lock a racing join waits on.
      if ("joinCode" in target) {
        await tx
          .update(households)
          .set({ joinCodeExpiresAt: new Date() })
          .where(eq(households.id, householdId));
      }

      return {
        joined: HouseholdUserSelectBaseSchema.parse(row),
        leftHouseholdId: current,
        memberIds,
        removedShares,
        moved,
      };
    },
    { retryUnique: true }
  );
}

async function householdIdForCode(tx: DbTransaction, code: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: households.id })
    .from(households)
    .where(eq(households.joinCode, code));

  return row?.id ?? null;
}

/**
 * Regenerates the join code for a household with a new one-minute expiration
 */
export async function regenerateJoinCode(
  householdId: string,
  version?: number
): Promise<MutationOutcome<HouseholdDto>> {
  const code = await generateUniqueJoinCode();
  const expiresAt = new Date(Date.now() + JOIN_CODE_LIFETIME_MS);

  const whereConditions = [eq(households.id, householdId)];

  if (version) {
    whereConditions.push(eq(households.version, version));
  }

  const [row] = await db
    .update(households)
    .set({
      joinCode: code,
      joinCodeExpiresAt: expiresAt,
      updatedAt: new Date(),
      version: sql`${households.version} + 1`,
    })
    .where(and(...whereConditions))
    .returning();

  if (!row) {
    return staleOutcome();
  }

  const validated = HouseholdSelectBaseSchema.safeParse(row);

  if (!validated.success) throw new Error("Failed to regenerate join code");

  return appliedOutcome(validated.data);
}

/**
 * Checks if a user is the admin of a household
 */
export async function isUserHouseholdAdmin(householdId: string, userId: string): Promise<boolean> {
  const household = await getHouseholdById(householdId);

  return household?.adminUserId === userId;
}

/** The admin removes a member, who lands in a new household of one. */
export async function kickUserFromHousehold(
  householdId: string,
  userIdToKick: string,
  adminUserId: string,
  name: string,
  { version }: { version?: number } = {}
): Promise<MovedOutcome> {
  return await moveToHouseholdOfOne(householdId, userIdToKick, name, {
    version,
    removedBy: adminUserId,
  });
}

/** Hands the admin role to another member, checked under the household's lock. */
export async function transferHouseholdAdmin(
  householdId: string,
  currentAdminId: string,
  newAdminId: string,
  version?: number
): Promise<MutationOutcome<HouseholdDto>> {
  return await lockedTransaction(async (tx) => {
    const [household] = await lockHouseholds(tx, [householdId]);

    if (household?.adminUserId !== currentAdminId) {
      throw new Error("Only the current admin can transfer admin privileges");
    }
    if (!(await memberIdsIn(tx, householdId)).includes(newAdminId)) {
      throw new Error("New admin must be a member of the household");
    }

    const whereConditions = [eq(households.id, householdId)];

    if (version) {
      whereConditions.push(eq(households.version, version));
    }

    const [row] = await tx
      .update(households)
      .set({
        adminUserId: newAdminId,
        updatedAt: new Date(),
        version: sql`${households.version} + 1`,
      })
      .where(and(...whereConditions))
      .returning();

    if (!row) {
      return staleOutcome();
    }

    const validated = HouseholdSelectBaseSchema.safeParse(row);

    if (!validated.success) throw new Error("Failed to transfer admin");

    return appliedOutcome(validated.data);
  });
}

/** The household carries `name`, case and outer space aside; the lookup and the join share it. */
const householdNamed = (name: string) =>
  sql`LOWER(${households.name}) = ${name.toLowerCase().trim()}`;

/**
 * Find a household by name (case-insensitive)
 */
export async function findHouseholdByName(name: string): Promise<HouseholdDto | null> {
  const rows = await db.select().from(households).where(householdNamed(name)).limit(1);

  const parsed = HouseholdSelectBaseSchema.safeParse(rows[0]);

  return parsed.success ? parsed.data : null;
}

/** The write of a household's new name. */
const renamedTo = (name: string) => ({
  name,
  updatedAt: new Date(),
  version: sql`${households.version} + 1`,
});

/** Names the account's household while it is a household of one; null once it is shared. */
export async function renameHouseholdOfOne(userId: string, name: string): Promise<string | null> {
  return await retryWhileMoved(null, async (tx) => {
    const household = await lockHouseholdOf(tx, userId);

    if (household === MOVED) return MOVED;
    if (!household || (await memberIdsIn(tx, household.id)).length > 1) return null;

    await tx.update(households).set(renamedTo(name.trim())).where(eq(households.id, household.id));

    return household.id;
  });
}

/** The admin names the household; the version guards a rename over one the admin has not seen. */
export async function renameHousehold(
  householdId: string,
  adminUserId: string,
  name: string,
  version: number
): Promise<MutationOutcome<HouseholdDto>> {
  const [row] = await db
    .update(households)
    .set(renamedTo(name))
    .where(
      and(
        eq(households.id, householdId),
        eq(households.adminUserId, adminUserId),
        eq(households.version, version)
      )
    )
    .returning();

  return row ? appliedOutcome(HouseholdSelectBaseSchema.parse(row)) : staleOutcome();
}

/** Gives every household still carrying the sign-up default a random name; how many it renamed. */
export async function nameDefaultHouseholds(name: () => string): Promise<number> {
  const unnamed = await db
    .select({ id: households.id })
    .from(households)
    .where(eq(households.name, NEW_HOUSEHOLD_NAME));

  for (const { id } of unnamed) {
    // Guarded again, so a rename since the read stands.
    await db
      .update(households)
      .set(renamedTo(name()))
      .where(and(eq(households.id, id), eq(households.name, NEW_HOUSEHOLD_NAME)));
  }

  return unnamed.length;
}

/** What one account deletion did, for the work that runs once it committed. */
export interface AccountDeletion {
  /** The household the account was in; null for an account already gone. */
  householdId: string | null;
  householdErased: boolean;
  successorId: string | null;
  /** Who stays in the household, longest-standing first. */
  memberIds: string[];
  /** The erased recipes and cookbooks, whose files are swept after the commit. */
  recipeIds: string[];
  cookbookIds: string[];
  /** The icon files an erased household's own foods showed, swept after the commit where unused. */
  iconFiles: string[];
  /** The plan entries for those recipes that became notes, in households that stay. */
  notes: Array<typeof plannedItems.$inferSelect>;
  /** The links those entries had, gone as they became notes. */
  removedShareLinks: RemovedShareLink[];
  /** The Household Shares an erased household gave or received. */
  removedShares: HouseholdShareRow[];
}

/** Deletes an account under its household's lock, handing the admin role on or taking a last
 * member's household along; plans of its recipes become notes before they cascade away. */
export async function deleteAccount(userId: string): Promise<AccountDeletion> {
  const deletion = await retryWhileMoved(MOVED, async (tx) => {
    await lockTree(tx);
    const own = eq(recipes.userId, userId);
    const plannedMeanwhile = await lockListsPlanning(tx, own);
    const household = await lockHouseholdOf(tx, userId);

    if (household === MOVED) return MOVED;
    const others = household
      ? (await memberIdsIn(tx, household.id)).filter((id) => id !== userId)
      : [];
    const successorId = household?.adminUserId === userId ? (others[0] ?? null) : null;
    const erased = household && others.length === 0 ? household.id : null;
    // Content rows after the household's: locked, so no household plans one of them meanwhile.
    const recipeIds = (
      await tx
        .select({ id: recipes.id })
        .from(recipes)
        .where(own)
        .orderBy(asc(recipes.id))
        .for("update")
    ).map((row) => row.id);

    if (await plannedMeanwhile()) return MOVED;
    const cookbookIds = (
      await tx.select({ id: cookbooks.id }).from(cookbooks).where(eq(cookbooks.userId, userId))
    ).map((row) => row.id);
    // An erased household's own plan goes with it, so only the others' entries become notes.
    const { notes, removedShareLinks } = await turnPlannedRecipesIntoNotes(tx, recipeIds, erased);
    const iconFiles = erased ? await listHouseholdIconFiles(tx, erased) : [];

    const removedShares = erased ? await removeHouseholdSharesTx(tx, erased) : [];

    if (erased) {
      await tx.delete(households).where(eq(households.id, erased));
    } else if (household && successorId) {
      await tx
        .update(households)
        .set({
          adminUserId: successorId,
          updatedAt: new Date(),
          version: sql`${households.version} + 1`,
        })
        .where(eq(households.id, household.id));
    }

    await tx.delete(users).where(eq(users.id, userId));

    return {
      householdId: household?.id ?? null,
      householdErased: erased !== null,
      successorId,
      memberIds: others,
      recipeIds,
      cookbookIds,
      iconFiles,
      notes,
      removedShareLinks,
      removedShares,
    };
  });

  if (deletion === MOVED) throw new Error("The account kept moving while being deleted");

  return deletion;
}

async function generateUniqueJoinCode(): Promise<string> {
  while (true) {
    const code = randomInt(1_000_000).toString().padStart(6, "0");

    const existing = await db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.joinCode, code))
      .limit(1);

    if (existing.length === 0) return code;
  }
}
