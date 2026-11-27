"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC, useTRPCClient } from "../trpc";

/** Reads a share's link on demand, past the query cache: the link is a secret, wanted once
 * at copy, so nothing keeps it. Null when the share has none. */
export function useShareLink() {
  const client = useTRPCClient();

  return async (shareId: string): Promise<string | null> =>
    (await client.shareLinks.url.query({ id: shareId })).url;
}

/** A shown share's link path, kept only while it is shown and never persisted; null until read
 * or when the share has none. `enabled` false reads nothing. */
export function useShareLinkUrl(shareId: string, enabled = true): string | null {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.shareLinks.url.queryOptions({ id: shareId }),
    enabled,
    gcTime: 0,
    retry: false,
  });

  return data?.url ?? null;
}
