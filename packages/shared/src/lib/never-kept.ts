/** Procedures that carry what a member said or photographed, words, names and amounts alike: they stay
 * out of the Outbox, the stored answers, the logs' messages and URLs. */
export const NEVER_KEPT_PATHS: ReadonlySet<string> = new Set([
  "pantry.readPhoto",
  "speech.readPhrase",
  "speech.hear",
  "speech.groceryStores",
]);
