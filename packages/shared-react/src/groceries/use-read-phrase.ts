import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { errorCodeOf, isBackendUnreachableError } from "@norish/shared/lib/trpc-errors";

import { useTRPCClient } from "../trpc";

const log = createClientLogger("speech");

/** How long the server may take over a phrase: an administrator's own model can be slow. */
const TIME_LIMIT_MS = 30_000;

/** The foods the server's AI names in one spoken phrase, or how it gave none: null where the server
 * refused or failed. Never stored for later. */
export function useReadPhrase() {
  const client = useTRPCClient();

  return (phrase: string, locale: string): Promise<string[] | "unreachable" | "timeout" | null> => {
    const signal = AbortSignal.timeout(TIME_LIMIT_MS);

    return client.speech.readPhrase
      .mutate({ phrase, locale }, { signal })
      .catch((error: unknown) => {
        // Never the message, which can hold the words said or a provider's text.
        log.warn(
          { kind: errorKind(error), code: errorCodeOf(error) },
          "The server did not read a phrase"
        );

        if (signal.aborted) return "timeout";

        return isBackendUnreachableError(error) ? "unreachable" : null;
      });
  };
}
