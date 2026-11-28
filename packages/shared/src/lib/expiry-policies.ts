/** How long a Share Link or a Household Share runs, shortest first. */
export const expiryPolicies = ["1day", "1week", "1month", "1year", "forever"] as const;

export type ExpiryPolicy = (typeof expiryPolicies)[number];

/** When something running by `policy` from `now` stops; null runs forever. */
export function resolveExpiresAt(policy: ExpiryPolicy, now = new Date()): Date | null {
  const expiresAt = new Date(now);

  switch (policy) {
    case "1day":
      expiresAt.setDate(expiresAt.getDate() + 1);

      return expiresAt;
    case "1week":
      expiresAt.setDate(expiresAt.getDate() + 7);

      return expiresAt;
    case "1month":
      expiresAt.setMonth(expiresAt.getMonth() + 1);

      return expiresAt;
    case "1year":
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);

      return expiresAt;
    case "forever":
      return null;
  }
}
