/** The height the recipe's tabs are kept at so that a tab too short for where the page is scrolled
 * doesn't move it: 0 when the tab reaches on its own. Runs on the iPhone's UI thread too. */
export function keptTabHeight({
  kept = Infinity,
  scrolled,
  stuckAt,
  room,
  height = 0,
}: {
  /** What they were kept at so far, which is never raised. Left out on a switch, which starts anew. */
  kept?: number;
  scrolled: number;
  /** How far the page is scrolled once the tab switch sticks. A switch scrolls back to it. */
  stuckAt: number;
  /** The height that fills the window under a stuck switch. */
  room: number;
  /** The selected tab's own height, unknown until it is laid out. */
  height: number | undefined;
}): number {
  "worklet";
  if (scrolled <= 0) return 0;
  // Whole points, as layout rounds and a fraction short would move the page.
  const needed = Math.ceil(room - Math.max(0, stuckAt - scrolled));
  const next = Math.min(kept, needed);

  return height < next ? next : 0;
}
