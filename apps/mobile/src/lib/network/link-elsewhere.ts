import { use } from "react";
import { ServerAddressContext } from "@/lib/network/server-address";
import { isOnServer } from "@/lib/network/server-url";
import { useLocalSearchParams } from "expo-router";

/** Whether the link the screen was opened from names another server than the Server Address (its
 * `server` origin): its token is that server's, so it is never sent here. */
export function useLinkElsewhere(): boolean {
  const address = use(ServerAddressContext);
  const { server } = useLocalSearchParams<{ server?: string }>();

  return server !== undefined && !isOnServer(address, server);
}
