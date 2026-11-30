import { isDemoRefused } from "@norish/shared-server/demo-mode";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { refusedError } from "./refusal";

/** Throws the demo refusal when a Demo Instance refuses the path and the caller is no admin. */
export function assertAllowedInDemo(path: string, isServerAdmin: boolean): void {
  if (!isServerAdmin && isDemoRefused(path)) {
    throw refusedError("FORBIDDEN", DEMO_REFUSAL, "Not available in the demo");
  }
}
