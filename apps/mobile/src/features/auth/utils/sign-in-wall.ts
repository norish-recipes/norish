/** The gap between the wall's photos and columns, and a photo's corner radius. */
export const WALL_GAP = 10;
export const WALL_RADIUS = 22;
const SHORT = 190;
const TALL = 230;

export type WallColumn = {
  /** Each photo's row in `.scratch/ios-duo/sign-in-photos.md`, top to bottom, with its height. */
  tiles: readonly { photo: number; height: number }[];
  up: boolean;
  /** One loop's duration. */
  seconds: number;
  /** How far into its loop the column starts. */
  offset: number;
};

/** The unfolded sign-in's photo wall, left to right; each column drifts the other way from its neighbour. */
export const WALL_COLUMNS: readonly WallColumn[] = [
  {
    tiles: [
      { photo: 0, height: SHORT },
      { photo: 1, height: TALL },
      { photo: 2, height: SHORT },
      { photo: 3, height: SHORT },
    ],
    up: true,
    seconds: 60,
    offset: 70,
  },
  {
    tiles: [
      { photo: 4, height: TALL },
      { photo: 5, height: SHORT },
      { photo: 6, height: TALL },
      { photo: 7, height: SHORT },
    ],
    up: false,
    seconds: 72,
    offset: 150,
  },
  {
    tiles: [
      { photo: 8, height: SHORT },
      { photo: 9, height: SHORT },
      { photo: 10, height: TALL },
      { photo: 11, height: SHORT },
    ],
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
