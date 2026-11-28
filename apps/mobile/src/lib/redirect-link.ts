import type { Href } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { getAuthTransportSnapshot } from "@/lib/auth/auth-session-sync";
import { router, useRootNavigationState } from "expo-router";

import { APP_LINK_SERVER } from "@norish/shared/lib/app-links";

import { showGroceriesSection } from "./groceries-section";
import { isSheetOpen } from "./tab-bar-visibility";
import { TAB_ROUTES } from "./tab-routes";

/** The time a sheet takes to leave, which the link waits out before it navigates. */
const DISMISS_MS = 400;

// `/groceries/pantry`, as a path or the end of a full link, before any query.
const PANTRY_LINK = /(^|\/)groceries\/pantry\/?([?#].*)?$/;

// The app path of a link: after a dev server's `scheme://host/--`, or after the scheme of `norish://recipe/b`.
const APP_PATH = /^(?:[a-z][\w+.-]*:\/\/[^/?#]*\/--|[a-z][\w+.-]*:\/)(\/.*)?$/i;

// Today and the recipe and cookbook pages, which Recipes' and Search's stacks share.
const SHARED_PAGE = /^\/+((?:recipe|cookbook)\/[^?#]*)?([?#].*)?$/;

// An invite's or a Share Link's page (a recipe of a shared cookbook too), and its query.
const HELD_LINK = /^\/(invite|share)\/([^/?#]+)(?:\/recipes\/([^/?#]+))?\/?(?:\?([^#]*))?(?:#.*)?$/;

/** The screen an invite or Share Link opens, its server's origin kept; null for any other link. */
export function heldLinkOf(appPath: string): Href | null {
  const [, kind, token, recipeId, query] = HELD_LINK.exec(appPath) ?? [];
  const server = new URLSearchParams(query).get(APP_LINK_SERVER) ?? undefined;

  if (!token || (kind === "invite" && recipeId)) return null;
  if (kind === "invite") return { pathname: "/invite/[token]", params: { token, server } };

  return recipeId
    ? { pathname: "/share/[token]/recipes/[recipeId]", params: { token, recipeId, server } }
    : { pathname: "/share/[token]", params: { token, server } };
}

// The invite or Share Link opened signed out, held until the sign-in it waits on opens it or is left.
let held: Href | null = null;

/** The link held across sign-in, once; null when none waits. */
export function takeHeldLink(): Href | null {
  const link = held;

  held = null;

  return link;
}

/** On a sign-in screen: leaving it without a session drops the link held for that sign-in. */
export function useHeldLinkForSignIn(): void {
  useEffect(
    () => () =>
      // A sign-in unmounts this in the commit that publishes the session, so check after it.
      queueMicrotask(() => {
        if (!getAuthTransportSnapshot().hasActiveSession) held = null;
      }),
    []
  );
}

/** At sign-in, opens the link held for it once the signed-in stack can navigate; `navigate`
 * leaves one already showing as it is. */
export function useOpenHeldLink(): void {
  const ready = useRootNavigationState()?.key !== undefined;
  const open = useEffectEvent(() => {
    const link = takeHeldLink();

    if (link) router.navigate(link);
  });

  useEffect(() => {
    if (ready) open();
  }, [ready]);
}

/** A link to a page both stacks hold, pinned to the Recipes tab's: unpinned, it opens in Search's
 * stack while Search is the tab showing. */
function inRecipesTab(path: string): string | null {
  const appPath = APP_PATH.exec(path)?.[1] ?? (path.startsWith("/") ? path : null);
  const shared = appPath === null ? null : SHARED_PAGE.exec(appPath);

  return shared ? `/(recipes)${shared[1] ? `/${shared[1]}` : ""}${shared[2] ?? ""}` : null;
}

/** Expo Router asks this of each outside link: an open sheet is dismissed first, the Pantry's link
 * opens Groceries on the Pantry, and a page Recipes and Search share opens in Recipes. */
export async function redirectLink({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): Promise<string> {
  const appPath = APP_PATH.exec(path)?.[1] ?? path;

  const link = heldLinkOf(appPath);

  if (link && !getAuthTransportSnapshot().hasActiveSession) held = link;
  if (!initial && isSheetOpen()) {
    router.dismissAll();
    await new Promise((resolve) => setTimeout(resolve, DISMISS_MS));
  }
  if (!PANTRY_LINK.test(path)) return inRecipesTab(path) ?? path;
  showGroceriesSection("pantry");

  return TAB_ROUTES.groceries.root;
}
