import { getPublisherClient } from "@norish/shared-server/valkey/client";

import { consumeFixedWindow } from "./fixed-window";

export const JOIN_CODE_TRIES = 5;
export const JOIN_CODE_WINDOW_SECONDS = 15 * 60;

/**
 * Counts an account's join tries in a fixed 15-minute window, on the counter `consumeApiKeyRequest`
 * uses; false past the fifth. Throws when Valkey is unreachable, so no try goes uncounted.
 */
export async function consumeJoinCodeTry(userId: string): Promise<boolean> {
  return consumeFixedWindow(`join-code-tries:${userId}`, JOIN_CODE_WINDOW_SECONDS, JOIN_CODE_TRIES);
}

// Only a live counter above zero goes down: an ended window stays ended, and DECR keeps its expiry.
const GIVE_BACK_SCRIPT = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count > 0 then redis.call("DECR", KEYS[1]) end
`;

/** Gives back a try whose code was not wrong, so only wrong codes use up the five. */
export async function returnJoinCodeTry(userId: string): Promise<void> {
  await (await getPublisherClient()).eval(GIVE_BACK_SCRIPT, 1, `join-code-tries:${userId}`);
}
