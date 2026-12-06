/** Household Shares (ADR-0045): one household opening its recipes and/or meal plan to another. */
import { createHash, randomBytes } from "node:crypto";
import type { SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { aliasedTable, and, asc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import type { Db, DbTransaction } from "@norish/db/drizzle";
import type {
  HouseholdShareDto,
  HouseholdSharesDto,
  SharedWhatDto as What,
} from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import type { ShareInviteRefusal } from "@norish/shared/lib/household-shares";
import { db } from "@norish/db/drizzle";
import { households, householdShares } from "@norish/db/schema";
import {
  HouseholdShareSchema,
  ShareInviteViewSchema,
} from "@norish/shared/contracts/zod/household-shares";
import { ShareLinkExpiryPolicySchema } from "@norish/shared/contracts/zod/share-links";
import { INVITE_TOKEN_BYTES } from "@norish/shared/lib/app-links";
import { resolveExpiresAt } from "@norish/shared/lib/expiry-policies";
import {
  householdShareStatus,
  SHARE_INVITE_LIFETIME_MS,
} from "@norish/shared/lib/household-shares";

import {
  householdIdIn,
  lockHouseholdOf,
  lockHouseholds,
  MOVED,
  retryWhileMoved,
} from "./household-locks";
import { getUsersByIds } from "./users";

export type HouseholdShareRow = typeof householdShares.$inferSelect;

/** `householdShareStatus`'s "live" as a query filter, for shares not ended. */
export const liveHouseholdShare = (now = new Date()) =>
  and(
    isNotNull(householdShares.acceptedAt),
    isNull(householdShares.endedAt),
    or(isNull(householdShares.expiresAt), gt(householdShares.expiresAt, now))
  );

/** A household that shares something with the reader's, by its name, and when that share ends
 * on its own (null: never). */
export type SharingHousehold = { id: string; name: string; expiresAt: Date | null };

/** The households with a live share of `what` to `householdId` now. */
export async function getHouseholdsSharingWith(
  householdId: string,
  what: "recipes" | "mealPlan",
  executor: Db = db
): Promise<SharingHousehold[]> {
  return await executor
    .select({
      id: householdShares.sharingHouseholdId,
      name: households.name,
      expiresAt: householdShares.expiresAt,
    })
    .from(householdShares)
    .innerJoin(households, eq(households.id, householdShares.sharingHouseholdId))
    .where(
      and(
        eq(householdShares.receivingHouseholdId, householdId),
        eq(householdShares[what], true),
        liveHouseholdShare()
      )
    )
    .orderBy(asc(households.name));
}

/** The households with a live share of `what` to `householdId` now, as a subquery. */
export function householdsSharingWithSql(householdId: string, what: "recipes" | "mealPlan") {
  return db
    .select({ id: householdShares.sharingHouseholdId })
    .from(householdShares)
    .where(
      and(
        eq(householdShares.receivingHouseholdId, householdId),
        eq(householdShares[what], true),
        liveHouseholdShare()
      )
    );
}

/** The households `householdId` shares `what` with through a live share now. */
export async function getHouseholdsSharedTo(
  householdId: string,
  what: "recipes" | "mealPlan"
): Promise<string[]> {
  const rows = await db
    .select({ id: householdShares.receivingHouseholdId })
    .from(householdShares)
    .where(
      and(
        eq(householdShares.sharingHouseholdId, householdId),
        eq(householdShares[what], true),
        liveHouseholdShare()
      )
    );

  return rows.flatMap((row) => (row.id ? [row.id] : []));
}

const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("base64url");

/** A fresh invite: 256 random bits, kept only as a hash, working for 24 hours. */
function newInvite() {
  const token = randomBytes(INVITE_TOKEN_BYTES).toString("base64url");

  return {
    token,
    columns: {
      inviteTokenHash: hashInviteToken(token),
      inviteExpiresAt: new Date(Date.now() + SHARE_INVITE_LIFETIME_MS),
    },
  };
}

/** A write's next version, counted in the query so no write is lost to one read before it. */
const bumped = () => ({ version: sql`${householdShares.version} + 1`, updatedAt: new Date() });

export function householdShareDto(
  row: HouseholdShareRow,
  householdName: string | null
): HouseholdShareDto {
  return HouseholdShareSchema.parse({ ...row, householdName });
}

const otherHousehold = aliasedTable(households, "other_household");

/** A household's shares not ended: those it gives, working invites too, and those it receives. */
export async function listHouseholdShares(householdId: string): Promise<HouseholdSharesDto> {
  const now = new Date();
  const given = await db
    .select({ share: householdShares, name: otherHousehold.name })
    .from(householdShares)
    .leftJoin(otherHousehold, eq(otherHousehold.id, householdShares.receivingHouseholdId))
    .where(
      and(
        eq(householdShares.sharingHouseholdId, householdId),
        isNull(householdShares.endedAt),
        or(isNotNull(householdShares.acceptedAt), gt(householdShares.inviteExpiresAt, now))
      )
    )
    .orderBy(asc(householdShares.createdAt));
  const received = await db
    .select({ share: householdShares, name: otherHousehold.name })
    .from(householdShares)
    .innerJoin(otherHousehold, eq(otherHousehold.id, householdShares.sharingHouseholdId))
    .where(
      and(eq(householdShares.receivingHouseholdId, householdId), isNull(householdShares.endedAt))
    )
    .orderBy(asc(householdShares.createdAt));

  return {
    given: given.map((row) => householdShareDto(row.share, row.name)),
    received: received.map((row) => householdShareDto(row.share, row.name)),
  };
}

/** The accepted shares not ended that `householdId` gives or receives: each shows its name to the
 * other side. */
export async function listAcceptedShares(
  householdId: string
): Promise<Pick<HouseholdShareRow, "id" | "sharingHouseholdId" | "receivingHouseholdId">[]> {
  return await db
    .select({
      id: householdShares.id,
      sharingHouseholdId: householdShares.sharingHouseholdId,
      receivingHouseholdId: householdShares.receivingHouseholdId,
    })
    .from(householdShares)
    .where(
      and(
        or(
          eq(householdShares.sharingHouseholdId, householdId),
          eq(householdShares.receivingHouseholdId, householdId)
        ),
        isNotNull(householdShares.acceptedAt),
        isNull(householdShares.endedAt)
      )
    );
}

/** Why an admin's write on a share did nothing: not the admin, not the share as last read, or it
 * would open nothing. */
export type ShareWriteRefusal = { refused: "forbidden" | "stale" | "empty" };

/** What a write sets under the Everyone policy (`recipesFixed`): recipes stay as stored, and a
 * share whose plan goes off must still open them. */
function opening(what: What, recipesFixed: boolean) {
  if (!recipesFixed) return { set: what, opensSomething: undefined };

  return {
    set: { mealPlan: what.mealPlan },
    opensSomething: what.mealPlan ? undefined : eq(householdShares.recipes, true),
  };
}

/** Runs `work` under the lock of the caller's household while the caller administers it. */
async function asHouseholdAdmin<T>(
  userId: string,
  work: (tx: DbTransaction, householdId: string) => Promise<T>
): Promise<T | ShareWriteRefusal> {
  return await retryWhileMoved({ refused: "forbidden" } as const, async (tx) => {
    const household = await lockHouseholdOf(tx, userId);

    if (household === MOVED) return MOVED;
    if (household?.adminUserId !== userId) return { refused: "forbidden" } as const;

    return await work(tx, household.id);
  });
}

/** A share an admin's write changed, with the invite's token when it made one. */
export type ShareWritten = { share: HouseholdShareRow; token?: string };

const written = (rows: HouseholdShareRow[]): ShareWritten | ShareWriteRefusal =>
  rows[0] ? { share: rows[0] } : { refused: "stale" };

/** Writes an accepted share where `where` holds and it would still open something; refused
 * "empty" when only the latter stopped it. */
async function writtenOpening(
  tx: DbTransaction,
  where: SQL | undefined,
  opensSomething: SQL | undefined,
  set: PgUpdateSetSource<typeof householdShares>
): Promise<ShareWritten | ShareWriteRefusal> {
  const rows = await tx
    .update(householdShares)
    .set(set)
    .where(and(where, opensSomething))
    .returning();

  if (rows[0] || !opensSomething) return written(rows);

  const [found] = await tx.select({ id: householdShares.id }).from(householdShares).where(where);

  return { refused: found ? "empty" : "stale" };
}

/** The caller's household offers `what` for `expiresIn`; answers the invite's token once. Under
 * the Everyone policy (`recipesFixed`) a new share stores recipes off. */
export async function createHouseholdShare(
  userId: string,
  what: What & { expiresIn: ExpiryPolicy },
  { recipesFixed }: { recipesFixed: boolean }
): Promise<Required<ShareWritten> | ShareWriteRefusal> {
  const recipes = what.recipes && !recipesFixed;

  if (!recipes && !what.mealPlan) return { refused: "empty" };

  return await asHouseholdAdmin(userId, async (tx, householdId) => {
    const invite = newInvite();
    const [share] = await tx
      .insert(householdShares)
      .values({
        sharingHouseholdId: householdId,
        recipes,
        mealPlan: what.mealPlan,
        expiryPolicy: what.expiresIn,
        ...invite.columns,
      })
      .returning();

    return { share: share!, token: invite.token };
  });
}

/** A share the caller's household gives, as last read, not ended. */
const givenShare = (householdId: string, ref: { id: string; version: number }) =>
  and(
    eq(householdShares.id, ref.id),
    eq(householdShares.version, ref.version),
    eq(householdShares.sharingHouseholdId, householdId),
    isNull(householdShares.endedAt)
  );

/** A new link for an invite not yet accepted; the old one stops working. */
export async function renewHouseholdShareInvite(
  userId: string,
  ref: { id: string; version: number }
): Promise<Required<ShareWritten> | ShareWriteRefusal> {
  return await asHouseholdAdmin(userId, async (tx, householdId) => {
    const invite = newInvite();
    const [share] = await tx
      .update(householdShares)
      .set({ ...invite.columns, ...bumped() })
      .where(and(givenShare(householdId, ref), isNull(householdShares.acceptedAt)))
      .returning();

    return share ? { share, token: invite.token } : ({ refused: "stale" } as const);
  });
}

/** Changes what an accepted share the caller's household gives opens; an invite's are fixed. */
export async function changeHouseholdShare(
  userId: string,
  ref: { id: string; version: number },
  what: What,
  { recipesFixed }: { recipesFixed: boolean }
): Promise<ShareWritten | ShareWriteRefusal> {
  const { set, opensSomething } = opening(what, recipesFixed);

  return await asHouseholdAdmin(userId, async (tx, householdId) =>
    writtenOpening(
      tx,
      and(givenShare(householdId, ref), isNotNull(householdShares.acceptedAt)),
      opensSomething,
      { ...set, ...bumped() }
    )
  );
}

/** Runs an expired share again for `expiresIn` from now, opening `what`; no new acceptance. */
export async function extendHouseholdShare(
  userId: string,
  ref: { id: string; version: number },
  { expiresIn, ...what }: What & { expiresIn: ExpiryPolicy },
  { recipesFixed }: { recipesFixed: boolean }
): Promise<ShareWritten | ShareWriteRefusal> {
  const { set, opensSomething } = opening(what, recipesFixed);

  return await asHouseholdAdmin(userId, async (tx, householdId) => {
    const now = new Date();

    return writtenOpening(
      tx,
      and(
        givenShare(householdId, ref),
        isNotNull(householdShares.acceptedAt),
        lte(householdShares.expiresAt, now)
      ),
      opensSomething,
      {
        ...set,
        expiryPolicy: expiresIn,
        expiresAt: resolveExpiresAt(expiresIn, now),
        ...bumped(),
      }
    );
  });
}

/** Ends a share the caller's household gives or receives, for both sides. */
export async function endHouseholdShare(
  userId: string,
  ref: { id: string; version: number }
): Promise<ShareWritten | ShareWriteRefusal> {
  return await asHouseholdAdmin(userId, async (tx, householdId) =>
    written(
      await tx
        .update(householdShares)
        .set({ endedAt: new Date(), ...bumped() })
        .where(
          and(
            eq(householdShares.id, ref.id),
            eq(householdShares.version, ref.version),
            isNull(householdShares.endedAt),
            or(
              eq(householdShares.sharingHouseholdId, householdId),
              eq(householdShares.receivingHouseholdId, householdId)
            )
          )
        )
        .returning()
    )
  );
}

/** Why an invite can't be taken as it stands, checked in the order a reader learns it. */
function inviteRefusal(
  share: HouseholdShareRow | undefined,
  readerHouseholdId: string,
  now: Date
): ShareInviteRefusal | null {
  if (!share || share.endedAt) return "gone";
  if (share.acceptedAt) return "used";
  if (householdShareStatus(share, now.getTime()) === "inviteExpired") return "expired";
  if (share.sharingHouseholdId === readerHouseholdId) return "own";

  return null;
}

/** The share the sharing household already gives the reader's, not ended. */
async function standingShareTo(tx: Db, from: string, to: string) {
  const [row] = await tx
    .select()
    .from(householdShares)
    .where(
      and(
        eq(householdShares.sharingHouseholdId, from),
        eq(householdShares.receivingHouseholdId, to),
        isNull(householdShares.endedAt)
      )
    );

  return row;
}

/** What an invite's page shows the reader: always one lookup by the token's hash. */
export async function viewHouseholdShareInvite(userId: string, token: string) {
  const now = new Date();
  const [share] = await db
    .select()
    .from(householdShares)
    .where(eq(householdShares.inviteTokenHash, hashInviteToken(token)));
  const readerHouseholdId = await householdIdIn(db, userId);

  if (!readerHouseholdId) throw new Error("Account has no household");
  const [reader] = await db
    .select({ id: households.id, name: households.name, adminUserId: households.adminUserId })
    .from(households)
    .where(eq(households.id, readerHouseholdId));

  if (!reader) throw new Error("Account has no household");
  const refusal = inviteRefusal(share, reader.id, now);

  if (refusal || !share)
    return ShareInviteViewSchema.parse({ state: "refused", refusal: refusal ?? "gone" });
  const standing = await standingShareTo(db, share.sharingHouseholdId, reader.id);

  if (standing && householdShareStatus(standing, now.getTime()) === "live") {
    return ShareInviteViewSchema.parse({ state: "refused", refusal: "already" });
  }
  const [sharing] = await db
    .select({ name: households.name })
    .from(households)
    .where(eq(households.id, share.sharingHouseholdId));
  // Names are stored encrypted; this read opens them.
  const [admin] = await getUsersByIds([reader.adminUserId]);

  return ShareInviteViewSchema.parse({
    state: "open",
    sharingHouseholdName: sharing?.name ?? "",
    receivingHouseholdName: reader.name,
    recipes: share.recipes,
    mealPlan: share.mealPlan,
    expiryPolicy: share.expiryPolicy,
    adminName: reader.adminUserId === userId ? null : (admin?.name ?? null),
  });
}

/** An accepted invite, with the expired share from the same household it ended, if any. */
export type ShareAccepted = { share: HouseholdShareRow; ended: HouseholdShareRow | null };

/** The caller's household, through its admin, takes the invite; one transaction under both
 * households' locks. An expired share from the same household is ended in its place. */
export async function acceptHouseholdShare(
  userId: string,
  token: string
): Promise<ShareAccepted | { refused: ShareInviteRefusal }> {
  const tokenHash = hashInviteToken(token);

  return await retryWhileMoved({ refused: "gone" } as const, async (tx) => {
    const current = await householdIdIn(tx, userId);

    if (!current) throw new Error("Account has no household");
    const [found] = await tx
      .select({ sharingHouseholdId: householdShares.sharingHouseholdId })
      .from(householdShares)
      .where(eq(householdShares.inviteTokenHash, tokenHash));

    if (!found) return { refused: "gone" } as const;
    const locked = await lockHouseholds(tx, [...new Set([current, found.sharingHouseholdId])]);

    if ((await householdIdIn(tx, userId)) !== current) return MOVED;
    const now = new Date();
    const [share] = await tx
      .select()
      .from(householdShares)
      .where(eq(householdShares.inviteTokenHash, tokenHash))
      .for("update");
    const refusal = inviteRefusal(share, current, now);

    if (refusal || !share) return { refused: refusal ?? "gone" } as const;
    if (!locked.some((household) => household.id === share.sharingHouseholdId)) {
      return { refused: "gone" } as const;
    }
    if (locked.find((household) => household.id === current)?.adminUserId !== userId) {
      return { refused: "not-admin" } as const;
    }
    const standing = await standingShareTo(tx, share.sharingHouseholdId, current);

    if (standing && householdShareStatus(standing, now.getTime()) === "live")
      return { refused: "already" } as const;
    const [ended] = standing
      ? await tx
          .update(householdShares)
          .set({ endedAt: now, ...bumped() })
          .where(eq(householdShares.id, standing.id))
          .returning()
      : [];
    const [accepted] = await tx
      .update(householdShares)
      .set({
        receivingHouseholdId: current,
        acceptedAt: now,
        expiresAt: resolveExpiresAt(ShareLinkExpiryPolicySchema.parse(share.expiryPolicy), now),
        ...bumped(),
      })
      .where(eq(householdShares.id, share.id))
      .returning();

    return { share: accepted!, ended: ended ?? null };
  });
}

/** Removes every share a household gives or receives, in the caller's transaction, before the
 * household goes; answers those not ended, to be announced to the other side. */
export async function removeHouseholdSharesTx(
  tx: DbTransaction,
  householdId: string
): Promise<HouseholdShareRow[]> {
  const removed = await tx
    .delete(householdShares)
    .where(
      or(
        eq(householdShares.sharingHouseholdId, householdId),
        eq(householdShares.receivingHouseholdId, householdId)
      )
    )
    .returning();

  return removed.filter((share) => share.endedAt === null);
}
