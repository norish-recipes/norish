import type { QueryClient } from "@tanstack/react-query";
import type { TRPCLink } from "@trpc/client";
import React, { useMemo, useSyncExternalStore } from "react";
import { authHeaders } from "@/lib/auth/auth-headers";
import { getAuthTransportSnapshot, subscribeAuthTransport } from "@/lib/auth/auth-session-sync";
import { getBackendWsUrl } from "@/lib/network/backend-ws-url";
import { getServerAddress } from "@/lib/network/server-address";

import type { AppRouter } from "@norish/trpc/client";
import { expireSession } from "@norish/shared-react/reader";
import { createTRPCProviderBundle } from "@norish/shared-react/trpc";
import { createClientLogger } from "@norish/shared/lib/logger";
import { TIME_ZONE_COOKIE } from "@norish/shared/lib/reader-today";

const log = createClientLogger("mobile-trpc");

type ManagedWebSocketClient = {
  close: () => Promise<void>;
};

const mobileWebSocketClients = new Set<ManagedWebSocketClient>();

export async function closeMobileTrpcConnections(): Promise<void> {
  const clients = Array.from(mobileWebSocketClients);

  await Promise.all(clients.map(async (client) => client.close().catch(() => null)));
}

/** The session's cookie plus the device's time zone, read per request: the server reads the
 * reader's date from it, as it does from a browser's cookie. */
function trpcHeaders(): { Cookie: string } {
  const { Cookie: session } = authHeaders();
  const zone = `${TIME_ZONE_COOKIE}=${Intl.DateTimeFormat().resolvedOptions().timeZone}`;

  return { Cookie: session ? `${session}; ${zone}` : zone };
}

type HeaderCapableWebSocket = typeof WebSocket & {
  new (
    url: string | URL,
    protocols?: string | string[],
    options?: { headers: Record<string, string> }
  ): WebSocket;
};

function createMobileWebSocket(): typeof WebSocket | undefined {
  const NativeWebSocket = globalThis.WebSocket as HeaderCapableWebSocket | undefined;

  if (!NativeWebSocket) {
    return undefined;
  }

  return class MobileWebSocketWithHeaders extends NativeWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      try {
        super(url, protocols, { headers: trpcHeaders() });
      } catch {
        super(url, protocols);
      }
    }
  } as unknown as typeof WebSocket;
}

const { TRPCProviderWrapper } = createTRPCProviderBundle({
  logger: log,
  getBaseUrl: getServerAddress,
  getWsUrl: () => getBackendWsUrl(getServerAddress()),
  getHeaders: trpcHeaders,
  // The session is the Cookie header; with credentials, iOS joins its own jar's cookies onto it.
  credentials: "omit",
  getWebSocketImpl: createMobileWebSocket,
  wsLazyEnabled: true,
  enableLoggerLink: false,
  onWebSocketClientCreate: (client) => {
    mobileWebSocketClients.add(client);
  },
  // The server closed the socket with 4401, or a request was answered 401: Session Expiry.
  onWebSocketUnauthorized: expireSession,
  onUnauthorized: expireSession,
});

/** `getQueryClient` and `mutationLink` come from the offline engine; both are read once. */
export function TrpcProvider({
  baseUrl,
  children,
  getQueryClient,
  mutationLink,
}: {
  baseUrl: string;
  children: React.ReactNode;
  getQueryClient: () => QueryClient;
  mutationLink: TRPCLink<AppRouter>;
}) {
  const authTransportSnapshot = useSyncExternalStore(
    subscribeAuthTransport,
    getAuthTransportSnapshot,
    getAuthTransportSnapshot
  );
  const providerKey = useMemo(
    () => `${baseUrl}:${authTransportSnapshot.version}`,
    [authTransportSnapshot.version, baseUrl]
  );

  return (
    <TRPCProviderWrapper
      key={providerKey}
      getQueryClient={getQueryClient}
      mutationLink={mutationLink}
    >
      {children}
    </TRPCProviderWrapper>
  );
}
