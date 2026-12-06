import { getPublisherClient } from "@norish/shared-server/valkey/client";

import { consumeFixedWindow } from "./secondary-storage";

export const JOIN_CODE_TRIES = 5;
export const JOIN_CODE_WINDOW_SECONDS = 15 * 60;

/**
 * Counts an account's join try in its current 15-minute slot; the slot's key, or null past the fifth.
 * A refused try is never counted. Throws when Valkey is unreachable, so no try goes uncounted.
 */
export async function consumeJoinCodeTry(userId: string): Promise<string | null> {
  const slot = Math.floor(Date.now() / 1000 / JOIN_CODE_WINDOW_SECONDS);
  const key = `join-code-tries:${userId}:${slot}`;

  return (await consumeFixedWindow(key, JOIN_CODE_WINDOW_SECONDS, JOIN_CODE_TRIES)) ? key : null;
}

// The key names its slot, so a late give-back lands on its own; never below zero, never a new key.
const GIVE_BACK_SCRIPT = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count > 0 then redis.call("DECR", KEYS[1]) end
`;

/** Gives back a try, by the key `consumeJoinCodeTry` returned, so only wrong codes use up the five. */
export async function returnJoinCodeTry(key: string): Promise<void> {
  await (await getPublisherClient()).eval(GIVE_BACK_SCRIPT, 1, key);
}
