import { TRPCClientError } from "@trpc/client";

import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

import { useTRPCClient } from "../trpc";

const log = createClientLogger("speech");

/** How long the server may take over a clip: a model of an administrator's own can be slow. */
const TIME_LIMIT_MS = 60_000;

/** The words of one recorded clip, empty where none were heard and null where it could not be
 * asked or failed. Never stored for later. */
export function useHearClip() {
  const client = useTRPCClient();

  return (clip: Blob, locale: string): Promise<string | null> => {
    const form = new FormData();

    form.append("clip", clip, "clip");
    form.append("locale", locale);

    return client.speech.hear
      .mutate(form, { signal: AbortSignal.timeout(TIME_LIMIT_MS) })
      .catch((error: unknown) => {
        const code = error instanceof TRPCClientError ? error.data?.code : undefined;

        // Never the message, which can hold a provider's text.
        log.warn({ kind: errorKind(error), code }, "The server did not hear a clip");

        return null;
      });
  };
}
