import { use } from "react";
import { ServerAddressContext } from "@/lib/network/server-address";
import { useLocalSearchParams } from "expo-router";

import { linkPlace } from "@norish/shared/lib/app-links";

/** Where the invite or Share Link the screen was opened from belongs: this server, another (its
 * token is that server's, so it is never sent here), or nowhere, which opens as a dead link. */
export function useLinkPlace(kind: "invite" | "share") {
  const address = use(ServerAddressContext);
  const { token, recipeId, server } = useLocalSearchParams<{
    token: string;
    recipeId?: string;
    server?: string;
  }>();

  return linkPlace({ kind, token, recipeId: recipeId ?? null, server: server ?? null }, address);
}
