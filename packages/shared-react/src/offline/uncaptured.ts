import { NEVER_KEPT_PATHS } from "@norish/shared/lib/never-kept";
import { ONE_TIME_SECRET_PATHS } from "@norish/shared/lib/one-time-secrets";

/** Routers whose every procedure stays out of the Outbox: admin settings carry API keys, and a
 * Household Share's writes need the server. */
const UNCAPTURED_ROUTERS: ReadonlySet<string> = new Set(["admin", "householdShares"]);

/** Procedures whose input is a credential (a CalDAV password, a site token value, a join code)
 * or whose response is a one-time secret. */
const UNCAPTURED_PROCEDURES: ReadonlySet<string> = new Set([
  "caldav.saveConfig",
  "caldav.testConnection",
  "caldav.fetchCalendars",
  "siteAuthTokens.create",
  "siteAuthTokens.update",
  "households.join",
  // Moderation of other accounts' links acts on the server's state now, not on replay.
  "shareLinks.revokeAdmin",
  "shareLinks.reactivateAdmin",
  "shareLinks.deleteAdmin",
  // Creating a list entry needs the server: it fails at once rather than waiting in the Outbox.
  "lists.add",
  // So does saving a copy from a Share Link, which a replay could otherwise save twice.
  "shareLinks.save",
  // What was said or photographed lives in memory only: let go of or dropped, it is not read later.
  ...NEVER_KEPT_PATHS,
  ...ONE_TIME_SECRET_PATHS,
]);

/** Whether a mutation is never stored for Replay: it fails with its own error, like a query. */
export const isUncaptured = (path: string): boolean =>
  (path.includes(".") && UNCAPTURED_ROUTERS.has(path.split(".")[0] ?? "")) ||
  UNCAPTURED_PROCEDURES.has(path);

/** The account's own writes, which no household change makes foreign: never household-checked. */
const ACCOUNT_ROUTERS: ReadonlySet<string> = new Set([
  "admin",
  "user",
  "caldav",
  "caldavSubscriptions",
  "siteAuthTokens",
]);

export const isAccountScoped = (path: string): boolean =>
  ACCOUNT_ROUTERS.has(path.split(".")[0] ?? "");
