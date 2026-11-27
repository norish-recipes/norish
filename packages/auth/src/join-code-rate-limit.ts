import { valkeySecondaryStorage } from "./secondary-storage";

export const JOIN_CODE_TRIES = 5;
export const JOIN_CODE_WINDOW_SECONDS = 15 * 60;

/**
 * Counts an account's join tries in a fixed 15-minute window, on the counter `consumeApiKeyRequest`
 * uses; false past the fifth. Throws when Valkey is unreachable, so no try goes uncounted.
 */
export async function consumeJoinCodeTry(userId: string): Promise<boolean> {
  const count = await valkeySecondaryStorage.increment(
    `join-code-tries:${userId}`,
    JOIN_CODE_WINDOW_SECONDS
  );

  return count <= JOIN_CODE_TRIES;
}
