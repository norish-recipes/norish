import { TRPCClientError } from "@trpc/client";

import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { isBackendUnreachableError } from "@norish/shared/lib/trpc-errors";

import { useTRPCClient } from "../trpc";

const log = createClientLogger("speech");

/** How long the server may take over a phrase: an administrator's own model can be slow. */
const TIME_LIMIT_MS = 30_000;

/** The foods the server's AI names in one spoken phrase, or how it gave none: null where the server
 * refused or failed. Never stored for later. */
export function useReadPhrase() {
  const client = useTRPCClient();

  return (phrase: string, locale: string): Promise<string[] | "unreachable" | "timeout" | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIME_LIMIT_MS);

    return client.speech.readPhrase
      .mutate({ phrase, locale }, { signal: controller.signal })
      .catch((error: unknown) => {
        const code = error instanceof TRPCClientError ? error.data?.code : undefined;

        // Never the message, which can hold the words said or a provider's text.
        log.warn({ kind: errorKind(error), code }, "The server did not read a phrase");

        if (controller.signal.aborted) return "timeout";

        return isBackendUnreachableError(error) ? "unreachable" : null;
      })
      .finally(() => clearTimeout(timer));
  };
}
