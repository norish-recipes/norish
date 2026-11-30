import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { DEMO_REFUSAL } from "@norish/shared/contracts/demo";

import { refusedError } from "./refusal";

/** What a Demo Instance refuses a member: a procedure path, or a router as `prefix.`. */
export const DEMO_REFUSED = [
  "user.deleteAccount",
  "user.updateName",
  "user.uploadAvatar",
  "user.deleteAvatar",
  "user.apiKeys.",
  "siteAuthTokens.create",
  "siteAuthTokens.update",
  "siteAuthTokens.remove",
  "caldav.",
  "households.leave",
  "householdShares.create",
  "householdShares.renewInvite",
  "recipes.uploadGalleryVideo",
  "recipes.requestEnrichment",
  "ingredients.generateIcon",
] as const;

export const isDemoRefused = (path: string) =>
  DEMO_REFUSED.some((entry) => (entry.endsWith(".") ? path.startsWith(entry) : path === entry));

/** Throws the demo refusal when the instance is a demo, the path is refused and the caller no admin. */
export function assertAllowedInDemo(path: string, isServerAdmin: boolean): void {
  if (SERVER_CONFIG.DEMO_MODE && !isServerAdmin && isDemoRefused(path)) {
    throw refusedError("FORBIDDEN", DEMO_REFUSAL, "Not available in the demo");
  }
}
