import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { errorCodeOf } from "@norish/shared/lib/trpc-errors";
import { uploadForm } from "@norish/shared/lib/upload-form";

import { useTRPCClient } from "../trpc";

const log = createClientLogger("speech");

/** How long the server may take over a clip: a model of an administrator's own can be slow. */
const TIME_LIMIT_MS = 60_000;

/** The words of one recorded clip, empty where none were heard and null where it could not be
 * asked or failed. Never stored for later. */
export function useHearClip() {
  const client = useTRPCClient();

  return (clip: Blob, locale: string): Promise<string | null> =>
    client.speech.hear
      .mutate(uploadForm({ clip, locale }), { signal: AbortSignal.timeout(TIME_LIMIT_MS) })
      .catch((error: unknown) => {
        // Never the message, which can hold a provider's text.
        log.warn(
          { kind: errorKind(error), code: errorCodeOf(error) },
          "The server did not hear a clip"
        );

        return null;
      });
}
