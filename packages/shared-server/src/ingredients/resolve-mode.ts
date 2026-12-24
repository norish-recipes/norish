/** Who resolves and why: a "person" write, an "upgrade" pass, a "repoint" of rows whose food went,
 * a "split" part AI found no food for, a "read" that only looks, or a "plan": what a "person" write
 * would find, near misses too. The last two write nothing. */
export type ResolveMode = "person" | "upgrade" | "repoint" | "split" | "read" | "plan";

/** Whether a mode mints a text the catalogue does not know; "repoint", "read" and "plan" only find. */
export function mintsIn(mode: ResolveMode): boolean {
  return mode !== "repoint" && mode !== "read" && mode !== "plan";
}
