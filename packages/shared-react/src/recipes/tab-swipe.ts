import type { RecipeTabKey } from "./recipe-tabs";

/** How much of its width a slow drag has to cover, or how fast a flick has to be, in points a second. */
const SWITCH_SHARE = 0.35;
const FLICK = 400;
/** How much of a drag past the first or last tab the content gives. */
const END_GIVE = 0.2;
/** A finger that moved less than this is still a tap. */
export const SWIPE_SLOP = 10;

type Place = { keys: readonly RecipeTabKey[]; selected: RecipeTabKey | undefined; rtl: boolean };

/** The tab a drag of `offset` uncovers, if there is one on that side: right to left, the next is on
 * the left. The worklets below run on the iPhone's UI thread. */
export function swipeNeighbour(
  offset: number,
  { keys, selected, rtl }: Place
): RecipeTabKey | undefined {
  "worklet";

  return keys[keys.indexOf(selected!) + (offset < 0 !== rtl ? 1 : -1)];
}

/** How far the content moves for a finger at `offset`: with it, less the slop so it doesn't jump as the
 * drag starts, and only a little past the first or last tab. */
export function swipeDrawn(offset: number, place: Place): number {
  "worklet";
  const drawn = Math.sign(offset) * Math.max(0, Math.abs(offset) - SWIPE_SLOP);

  return swipeNeighbour(offset, place) ? drawn : drawn * END_GIVE;
}

/** The tab a swipe ends on: the neighbour after a flick or a long enough drag, or none. */
export function swipedTo({
  offset,
  velocity,
  width,
  ...place
}: Place & { offset: number; velocity: number; width: number }): RecipeTabKey | undefined {
  "worklet";
  const flicked = Math.abs(velocity) > FLICK && velocity * offset > 0;
  const far = Math.abs(offset) > width * SWITCH_SHARE;

  return Math.abs(offset) > SWIPE_SLOP && (flicked || far)
    ? swipeNeighbour(offset, place)
    : undefined;
}
