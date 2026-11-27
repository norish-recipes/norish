/** The server's reason for each refused invite; each client shows its own copy for it. */
export const SHARE_INVITE_REFUSALS = {
  gone: "This invite no longer works",
  used: "This invite has already been used",
  expired: "This invite has expired",
  own: "This invite is from your own household",
  already: "This household already shares with yours",
  "not-admin": "Only the household admin can accept",
} as const;

export type ShareInviteRefusal = keyof typeof SHARE_INVITE_REFUSALS;

/** The refusal a failed accept's message names, if it is one. */
export const shareInviteRefusalOf = (message: string): ShareInviteRefusal | undefined =>
  (Object.keys(SHARE_INVITE_REFUSALS) as ShareInviteRefusal[]).find(
    (key) => SHARE_INVITE_REFUSALS[key] === message
  );

/** How long an invite link works. */
export const SHARE_INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;

export type HouseholdShareStatus = "invited" | "inviteExpired" | "live" | "expired";

/** Where a share not yet ended stands at `now`; the server's `liveHouseholdShare` is the same rule. */
export function householdShareStatus(
  share: { acceptedAt: Date | null; expiresAt: Date | null; inviteExpiresAt: Date },
  now: number = Date.now()
): HouseholdShareStatus {
  if (!share.acceptedAt) return share.inviteExpiresAt.getTime() > now ? "invited" : "inviteExpired";

  return share.expiresAt === null || share.expiresAt.getTime() > now ? "live" : "expired";
}
