import { consumeFixedWindow } from "@norish/auth/secondary-storage";
import { DEMO_REFUSAL_MESSAGE, demoLimitOf, isDemoRefused } from "@norish/shared-server/demo-mode";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { refusedError } from "./refusal";

/**
 * A Demo Instance's guard for a member: refuses what it does not allow, then counts a mutation
 * against its client IP's window and throws past it. A refused action is never counted.
 */
export async function guardDemoProcedure(
  path: string,
  type: string,
  clientIp: string | null | undefined,
  isServerAdmin: boolean
): Promise<void> {
  if (isDemoRefused(path, isServerAdmin)) {
    throw refusedError("FORBIDDEN", DEMO_REFUSAL, DEMO_REFUSAL_MESSAGE);
  }
  if (isServerAdmin) return;
  const limit = type === "mutation" ? demoLimitOf(path) : null;

  if (!limit) return;
  const key = `demo-rate:${limit.window}:${clientIp ?? "unknown"}`;

  if (!(await consumeFixedWindow(key, limit.seconds, limit.max))) {
    throw refusedError("TOO_MANY_REQUESTS", DEMO_RATE_LIMITED, "Too many changes, try again later");
  }
}
