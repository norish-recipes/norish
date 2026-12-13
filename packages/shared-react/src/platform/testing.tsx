import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCUntypedClient } from "@trpc/client";
import superjson from "superjson";
import { vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import type { DeviceKind } from "@norish/shared/contracts/zod/device-preferences";
import { DEMO_RATE_LIMITED } from "@norish/shared/contracts/demo";

import type { PlatformAdapter } from "./platform";
import { createTRPCClientLinks } from "../trpc/trpc-links";
import { PlatformProvider } from "./platform";

export { keyOf } from "../trpc/testing";

/** A test's platform: spies for toasts, navigation, errors and sign-out's steps, a storage that holds nothing. */
export function fakePlatformAdapter(
  deviceKind: DeviceKind = "phone",
  reader: User | null = null
): PlatformAdapter {
  return {
    toast: { show: vi.fn(), translate: (id) => id },
    navigation: { toHome: vi.fn(), toRecipe: vi.fn() },
    showError: vi.fn(),
    storage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
    deviceKind,
    session: { user: reader, isPending: false },
    endSession: vi.fn(async () => {}),
    leave: vi.fn(),
    offlineEngine: { clearForSignOut: vi.fn(async () => {}) },
  };
}

/** A QueryClient that never retries and keeps what it holds for the whole test. */
export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

/** The providers the shared hooks read: the query client and the app's platform adapter. */
export function createTestWrapper(
  queryClient: QueryClient,
  adapter: PlatformAdapter = fakePlatformAdapter()
) {
  return function TestWrapper({ children }: { children: ReactNode }) {
    "use memo";

    return (
      <PlatformProvider adapter={adapter}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </PlatformProvider>
    );
  };
}

/** Sends mutation `path` through the apps' own links to a server answering with `data`; rejects. */
export async function sendAnswered(
  path: string,
  data: { code: string; httpStatus: number; refusal?: string },
  context?: Record<string, unknown>
): Promise<never> {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: superjson.serialize({ message: data.code, code: -1, data }) }),
          { status: data.httpStatus, headers: { "content-type": "application/json" } }
        )
    )
  );
  const client = createTRPCUntypedClient({
    links: createTRPCClientLinks({
      logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
      getBaseUrl: () => "http://norish.test",
      includeSubscriptions: false,
      enableLoggerLink: false,
    }),
  });

  try {
    return (await client.mutation(path, {}, { context })) as never;
  } finally {
    vi.unstubAllGlobals();
  }
}

/** A Demo Instance's answer once the client IP's hour of changes is used up. */
export const sendRateLimited = (path: string, context?: Record<string, unknown>) =>
  sendAnswered(
    path,
    { code: "TOO_MANY_REQUESTS", httpStatus: 429, refusal: DEMO_RATE_LIMITED },
    context
  );
