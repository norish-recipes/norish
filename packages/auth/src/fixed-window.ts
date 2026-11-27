import { valkeySecondaryStorage } from "./secondary-storage";

/** Counts one use of `key` in a fixed window from its first use; false past `max`. */
export async function consumeFixedWindow(
  key: string,
  windowSeconds: number,
  max: number
): Promise<boolean> {
  return (await valkeySecondaryStorage.increment(key, windowSeconds)) <= max;
}
