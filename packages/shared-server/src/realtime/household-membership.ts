import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";
import type { MovedContent } from "@norish/db/repositories/households";
import type { HouseholdUserInfo } from "@norish/shared/contracts/realtime/households";
import { getCookbookRow } from "@norish/db/repositories/cookbooks";
import { listDashboardRecipesByIds } from "@norish/db/repositories/recipes";
import { invalidateHouseholdCacheForUsers } from "@norish/shared-server/cache/household";
import { createLogger } from "@norish/shared-server/logger";
import { shareAudiences, sharedCard } from "@norish/shared-server/realtime/audience";
import { emitConnectionInvalidation } from "@norish/shared-server/realtime/connection";
import { cookbooks } from "@norish/shared-server/realtime/cookbooks";
import { announceHouseholdShare } from "@norish/shared-server/realtime/household-shares";
import { households } from "@norish/shared-server/realtime/households";
import { recipes } from "@norish/shared-server/realtime/recipes";
import { bumpViewEpoch } from "@norish/shared-server/realtime/resume";

const log = createLogger("realtime:household-membership");

/** Who hears a committed membership change: the account that moved, then those who stay. */
interface MembershipAnnouncements {
  toMover?: () => Promise<void>;
  toOthers?: () => Promise<void>;
}

/** What went with its Owner: households the old household shares recipes with hear it gone, and
 * those the new one shares with hear it arrive (ADR-0045). */
export async function announceMovedContent(moved: MovedContent): Promise<void> {
  const { recipeIds, cookbookIds } = moved;

  for (const audience of await shareAudiences(moved.from)) {
    if (recipeIds.length > 0) await recipes.publish("deleted", { ids: recipeIds }, audience);
    for (const id of cookbookIds) await cookbooks.publish("deleted", { id }, audience);
  }

  const arriving = await shareAudiences(moved.to);

  if (arriving.length === 0) return;
  const cards = (await listDashboardRecipesByIds(recipeIds, { householdId: moved.to })).map(
    sharedCard
  );
  const rows = (await Promise.all(cookbookIds.map(getCookbookRow))).flatMap((row) =>
    row ? [row] : []
  );

  for (const audience of arriving) {
    if (cards.length > 0) await recipes.publish("recipeBatchCreated", { recipes: cards }, audience);
    for (const cookbook of rows) await cookbooks.publish("created", { cookbook }, audience);
  }
}

/**
 * Drops the household cache and older cursors, tells the mover, then its Scope Change (ADR-0033)
 * without waiting on those who stay, who hear next, then the shares of what moved with it. Each
 * step runs even when an earlier one throws.
 */
export async function announceMembershipChange(
  change: { userId: string; reason: string; affectedUserIds: string[]; moved?: MovedContent },
  announce: MembershipAnnouncements
): Promise<void> {
  try {
    await Promise.all([
      invalidateHouseholdCacheForUsers([change.userId, ...change.affectedUserIds]),
      bumpViewEpoch(),
    ]);
  } finally {
    try {
      await announce.toMover?.();
    } finally {
      try {
        await emitConnectionInvalidation(change.userId, change.reason);
      } finally {
        try {
          await announce.toOthers?.();
        } finally {
          if (change.moved) await announceMovedContent(change.moved);
        }
      }
    }
  }
}

/** An account joined a household: the joiner rescopes, its members hear who, then the other side
 * of each share its merged household gave up hears it ended. */
export async function announceHouseholdJoin(
  join: {
    householdId: string;
    user: { id: string; name: () => Promise<string | null>; version: number };
    memberIds: string[];
    reason: string;
    leftHouseholdId: string;
    removedShares: HouseholdShareRow[];
    moved: MovedContent;
  },
  toJoiner?: () => Promise<void>
): Promise<void> {
  await announceMembershipChange(
    {
      userId: join.user.id,
      reason: join.reason,
      affectedUserIds: join.memberIds,
      moved: join.moved,
    },
    {
      toMover: toJoiner,
      toOthers: async () => {
        try {
          const user: HouseholdUserInfo = {
            id: join.user.id,
            name: await join.user.name(),
            version: join.user.version,
            isAdmin: false,
          };

          await households.publish("userJoined", { user }, { householdId: join.householdId });
        } finally {
          // Unawaited and caught per share, so one failure neither stops the rest nor holds the join.
          for (const share of join.removedShares) {
            announceHouseholdShare(share, "ended", { except: join.leftHouseholdId }).catch(
              (error: unknown) => log.error({ error, shareId: share.id }, "Share end not announced")
            );
          }
        }
      },
    }
  );
}
