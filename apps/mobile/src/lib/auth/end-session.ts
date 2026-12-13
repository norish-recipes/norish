import { resetAuthClientStorage } from "@/lib/auth/auth-client";
import { clearCalendarWidgets } from "@/lib/calendar-widgets";
import { clearPantryNotificationsExcept } from "@/lib/pantry-notifications";
import { resetSearchSession } from "@/lib/search-session";
import { endRecipeTimers } from "@/lib/timer-notifications";
import { closeMobileTrpcConnections } from "@/lib/trpc/trpc-provider";

import type { SessionScope } from "@norish/shared-react/platform";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("auth");

// A stalled connection must not hold the tap; aborted, so a late answer cannot clear a newer sign-in's cookie.
const REMOTE_SIGN_OUT_TIMEOUT_MS = 5_000;

type SignOutClient = {
  signOut: (options: { fetchOptions: { signal: AbortSignal } }) => Promise<unknown>;
};

/** Ends the session on the server too when `scope` is everywhere and it answers, and on this
 * device always; `widgetSignIn` is the line the cleared widgets show. */
export async function endSession(
  authClient: SignOutClient,
  scope: SessionScope,
  widgetSignIn: string
): Promise<void> {
  // A 401 may be a passing server error, so Session Expiry ends only the device's copy.
  if (scope === "everywhere") await signOutRemotely(authClient);

  // Every sign-out and expiry passes here, so Search starts over even when the owner signal missed it.
  resetSearchSession();

  // Not awaited: a socket mid-reconnect closes only once it opens. A retired client's 401s are ignored.
  void closeMobileTrpcConnections();

  try {
    await resetAuthClientStorage();
  } catch (error) {
    log.warn({ error }, "Failed to reset auth client storage during sign out");
  }

  // A failed end is logged and the next session's syncs still run.
  await Promise.all([
    endRecipeTimers(),
    clearPantryNotificationsExcept(),
    clearCalendarWidgets(widgetSignIn),
  ]);
}

async function signOutRemotely(authClient: SignOutClient): Promise<void> {
  const controller = new AbortController();
  const timedOut = new Promise((_, reject) =>
    controller.signal.addEventListener("abort", () =>
      reject(new Error("Remote sign out timed out"))
    )
  );
  const timer = setTimeout(() => controller.abort(), REMOTE_SIGN_OUT_TIMEOUT_MS);

  try {
    await Promise.race([
      authClient.signOut({ fetchOptions: { signal: controller.signal } }),
      timedOut,
    ]);
  } catch (error) {
    log.warn({ error }, "Remote sign out failed, resetting local auth client state");
  } finally {
    clearTimeout(timer);
  }
}
