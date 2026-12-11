import type { SignInPhoto } from "@norish/shared/lib/sign-in-photos";
import { SIGN_IN_PHOTOS } from "@norish/shared/lib/sign-in-photos";

/** The gap between the wall's photos and columns, and a photo's corner radius. */
export const WALL_GAP = 10;
export const WALL_RADIUS = 22;
const SHORT = 190;
const TALL = 230;

export type WallColumn = {
  /** The column's photos top to bottom, with their heights. */
  tiles: readonly { photo: SignInPhoto; height: number }[];
  up: boolean;
  /** One loop's duration. */
  seconds: number;
  /** How far into its loop the column starts. */
  offset: number;
};

// The photos from `from` on, one per height.
function tiles(from: number, heights: readonly number[]) {
  return SIGN_IN_PHOTOS.slice(from, from + heights.length).map((photo, index) => ({
    photo,
    height: heights[index] ?? SHORT,
  }));
}

/** The unfolded sign-in's photo wall, left to right; each column drifts the other way from its neighbour. */
export const WALL_COLUMNS: readonly WallColumn[] = [
  {
    tiles: tiles(0, [SHORT, TALL, SHORT, SHORT]),
    up: true,
    seconds: 60,
    offset: 70,
  },
  {
    tiles: tiles(4, [TALL, SHORT, TALL, SHORT]),
    up: false,
    seconds: 72,
    offset: 150,
  },
  {
    tiles: tiles(8, [SHORT, SHORT, TALL, SHORT]),
    up: true,
    seconds: 52,
    offset: 26,
  },
];

/** A column's translateY at the start and end of one loop; under Reduce Motion it ends where it starts. */
export function columnDrift(column: WallColumn, reduceMotion: boolean) {
  const loop = column.tiles.reduce((sum, tile) => sum + tile.height + WALL_GAP, 0);
  const start = -column.offset - (column.up ? 0 : loop);
  const end = column.up ? start - loop : start + loop;

  return { start, end: reduceMotion ? start : end };
}
