import type { Href } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { getAuthTransportSnapshot } from "@/lib/auth/auth-session-sync";
import { subscribeServerAddressChange } from "@/lib/network/server-address";
import { router, useRootNavigationState } from "expo-router";

import { appLinkFromPath } from "@norish/shared/lib/app-links";

import { closeSheet } from "./after-sheet";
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

/** The screen an invite or Share Link opens, its server kept; null for any other link. */
export function heldLinkOf(appPath: string): Href | null {
  const link = appLinkFromPath(appPath);

  if (!link) return null;

  const { token, recipeId } = link;
  const server = link.server ?? undefined;

  if (link.kind === "invite") return { pathname: "/invite/[token]", params: { token, server } };

  return recipeId
    ? { pathname: "/share/[token]/recipes/[recipeId]", params: { token, recipeId, server } }
    : { pathname: "/share/[token]", params: { token, server } };
}

// The invite or Share Link opened signed out, held until the sign-in it waits on opens it or is
// left; another Server Address is another server's sign-in, so a change drops it.
let held: Href | null = null;

subscribeServerAddressChange(() => {
  held = null;
});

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

type State = { routes: readonly { key?: string; state?: State }[] } | undefined;
type Navigation = {
  getRootState: () => State;
  getCurrentRoute: () => { key: string; name: string } | undefined;
  getCurrentOptions: () => { presentation?: string } | undefined;
};

const routeKeys = (state: State): (string | undefined)[] =>
  state?.routes.flatMap((route) => [route.key, ...routeKeys(route.state)]) ?? [];

/** Whether a sheet or full-screen modal is in front: a page another stack pushes lands under it. The
 * recipe's own viewer is not one: a recipe opens over it, as over cook mode, which names none. */
const isCovered = (navigation: Navigation) =>
  !["card", undefined].includes(navigation.getCurrentOptions()?.presentation) &&
  navigation.getCurrentRoute()?.name !== "viewer";

// What opens once the covers have gone: the last tap's, while an earlier one closes them.
let waiting: (() => void) | null = null;

/** Runs `open`, at once with the page in view, else once each sheet and full-screen modal over it is
 * closed. Dropped if one does not close, or if a page that was not there at the tap is in front. */
export async function openUncovered(navigation: Navigation, open: () => void) {
  const closing = waiting !== null;

  if (!closing && !isCovered(navigation)) return open();
  waiting = open;
  if (closing) return;
  try {
    const under = new Set(routeKeys(navigation.getRootState()));

    while (isCovered(navigation)) {
      under.delete(navigation.getCurrentRoute()?.key);
      closeSheet();
      await new Promise((resolve) => setTimeout(resolve, DISMISS_MS));
      if (!under.has(navigation.getCurrentRoute()?.key)) return;
    }
    waiting();
  } finally {
    waiting = null;
  }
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
