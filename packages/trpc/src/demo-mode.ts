import { consumeFixedWindow } from "@norish/auth/secondary-storage";
import { demoLimitOf, isDemoRefused } from "@norish/shared-server/demo-mode";
import { DEMO_RATE_LIMITED, DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { refusedError } from "./refusal";

/** Throws the demo refusal when a Demo Instance refuses the path and the caller is no admin. */
export function assertAllowedInDemo(path: string, isServerAdmin: boolean): void {
  if (!isServerAdmin && isDemoRefused(path)) {
    throw refusedError("FORBIDDEN", DEMO_REFUSAL, "Not available in the demo");
  }
}

/** Counts a member's mutation against its client IP's window on a Demo Instance; throws past it. */
export async function consumeDemoAllowance(
  path: string,
  clientIp: string | null | undefined,
  isServerAdmin: boolean
): Promise<void> {
  const limit = isServerAdmin ? null : demoLimitOf(path);

  if (!limit) return;
  const key = `demo-rate:${limit.window}:${clientIp ?? "unknown"}`;

  if (!(await consumeFixedWindow(key, limit.seconds, limit.max))) {
    throw refusedError("TOO_MANY_REQUESTS", DEMO_RATE_LIMITED, "Too many changes, try again later");
  }
}
