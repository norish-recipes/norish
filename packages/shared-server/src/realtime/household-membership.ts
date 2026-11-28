import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";
import type { MovedContent } from "@norish/db/repositories/households";
import type { HouseholdUserInfo } from "@norish/shared/contracts/realtime/households";
import { invalidateHouseholdCacheForUsers } from "@norish/shared-server/cache/household";
import { createLogger } from "@norish/shared-server/logger";
import { announceSharedPlansChanged } from "@norish/shared-server/realtime/calendar-items";
import { emitConnectionInvalidation } from "@norish/shared-server/realtime/connection";
import {
  announceHouseholdShare,
  announceSharedViewChanged,
} from "@norish/shared-server/realtime/household-shares";
import { households } from "@norish/shared-server/realtime/households";
import { bumpViewEpoch } from "@norish/shared-server/realtime/resume";

const log = createLogger("realtime:household-membership");

/** Who hears a committed membership change: the account that moved, then those who stay. */
interface MembershipAnnouncements {
  toMover?: () => Promise<void>;
  toOthers?: () => Promise<void>;
}

/** What went with its Owner: households either side shares recipes or its plan with hear, with no
 * content, that what they view changed (ADR-0045); the household's own members hear it as before. */
export async function announceMovedContent(moved: MovedContent): Promise<void> {
  if (moved.recipeIds.length > 0 || moved.cookbookIds.length > 0) {
    await announceSharedViewChanged([moved.from, moved.to]);
  }
  // A moved recipe is no longer the old household's own, which its shared plan names by.
  if (moved.recipeIds.length > 0 || moved.planEntries) {
    announceSharedPlansChanged([moved.from, moved.to]);
  }
}

/** Drops the household cache and older cursors, tells the mover, its Scope Change (ADR-0033),
 * those who stay, then the shares of what moved; each step runs even when an earlier one throws. */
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
