import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";
import type { HouseholdUserInfo } from "@norish/shared/contracts/realtime/households";
import { invalidateHouseholdCacheForUsers } from "@norish/shared-server/cache/household";
import { createLogger } from "@norish/shared-server/logger";
import { emitConnectionInvalidation } from "@norish/shared-server/realtime/connection";
import { announceHouseholdShare } from "@norish/shared-server/realtime/household-shares";
import { households } from "@norish/shared-server/realtime/households";
import { bumpViewEpoch } from "@norish/shared-server/realtime/resume";

const log = createLogger("realtime:household-membership");

/** Who hears a committed membership change: the account that moved, then those who stay. */
interface MembershipAnnouncements {
  toMover?: () => Promise<void>;
  toOthers?: () => Promise<void>;
}

/**
 * Drops the household cache and older cursors, tells the mover, then its Scope Change (ADR-0033)
 * without waiting on those who stay, who hear last. Each step runs even when an earlier one throws.
 */
export async function announceMembershipChange(
  change: { userId: string; reason: string; affectedUserIds: string[] },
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
        await announce.toOthers?.();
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
  },
  toJoiner?: () => Promise<void>
): Promise<void> {
  await announceMembershipChange(
    { userId: join.user.id, reason: join.reason, affectedUserIds: join.memberIds },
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
