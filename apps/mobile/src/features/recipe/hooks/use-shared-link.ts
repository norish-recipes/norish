import { useLinkPlace } from "@/lib/network/link-place";
import { useLocalSearchParams } from "expo-router";

import type { ShownLink } from "@norish/shared-react/recipes";
import { useSharedViewQuery } from "@norish/shared-react/recipes";

/** The page key of a Share Link's screen: its page and the sheets it presents share it. */
export const sharedPageKey = (token: string, recipeId: string | null | undefined) =>
  recipeId ? `share:${token}/${recipeId}` : `share:${token}`;

/** The Share Link a screen was opened from and what it shows, read from this server only when the
 * link belongs here; nothing of it is kept offline. */
export function useSharedLink() {
  const { token, recipeId, server } = useLocalSearchParams<{
    token: string;
    recipeId?: string;
    server?: string;
  }>();
  const place = useLinkPlace("share");
  const { view, error } = useSharedViewQuery(place === "here" ? token : null, recipeId ?? null);
  const link: ShownLink = { token, recipeId: recipeId ?? null, server: server ?? "" };

  return { place, view, error, link, key: sharedPageKey(token, recipeId) };
}
