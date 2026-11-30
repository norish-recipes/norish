import { consumeFixedWindow } from "@norish/auth/secondary-storage";
import { demoLimitOf, isDemoRefused } from "@norish/shared-server/demo-mode";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { refusedError } from "./refusal";

/**
 * A Demo Instance's guard for a member: refuses what it does not allow, then counts a mutation
 * against its client IP's window and throws past it. A refused action is never counted.
 */
export async function guardDemo(
  path: string,
  type: string,
  clientIp: string | null | undefined,
  isServerAdmin: boolean
): Promise<void> {
  if (isServerAdmin) return;
  if (isDemoRefused(path)) {
    throw refusedError("FORBIDDEN", DEMO_REFUSAL, "Not available in the demo");
  }
  const limit = type === "mutation" ? demoLimitOf(path) : null;

  if (!limit) return;
  const key = `demo-rate:${limit.window}:${clientIp ?? "unknown"}`;

  if (!(await consumeFixedWindow(key, limit.seconds, limit.max))) {
    throw refusedError("TOO_MANY_REQUESTS", DEMO_RATE_LIMITED, "Too many changes, try again later");
  }
}
