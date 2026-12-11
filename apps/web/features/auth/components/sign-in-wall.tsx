import Image from "next/image";

import { addBasePath } from "@norish/shared/lib/base-path";

// In the order of `.scratch/ios-duo/sign-in-photos.md`.
const PHOTOS = [
  "pancakes-syrup",
  "salad-lettuce",
  "food-burger",
  "mexican-tacos",
  "waffles-breakfast",
  "salmon-zucchini",
  "pasta-salad",
  "pho-soup",
  "bowl-soup",
  "tomatoes-bocconcini",
  "pizza-cheese",
  "pancake-raspberry",
];

/** Left to right, three photos each; every column drifts the other way from its neighbour and
 * starts `offset` px into its loop. */
export const WALL_COLUMNS = [
  { photos: PHOTOS.slice(0, 3), up: true, seconds: 60, offset: 40 },
  { photos: PHOTOS.slice(3, 6), up: false, seconds: 72, offset: 190 },
  { photos: PHOTOS.slice(6, 9), up: true, seconds: 52, offset: 110 },
  { photos: PHOTOS.slice(9), up: false, seconds: 66, offset: 250 },
];

// The drift moves a column by one copy of its photos (a quarter); four copies cover windows ~2300 px tall.
const COPIES = 4;

/** Sign-in's drifting food photos over the left half from 1024 px; decorative, still under reduced motion. */
export function SignInWall() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-0 hidden w-1/2 grid-cols-4 items-start gap-3 overflow-hidden lg:grid"
      data-testid="sign-in-wall"
    >
      {WALL_COLUMNS.map((column) => (
        <div
          key={column.photos[0]}
          className="sign-in-wall-column"
          style={{
            marginTop: -column.offset,
            animationDuration: `${column.seconds}s`,
            animationDirection: column.up ? "normal" : "reverse",
          }}
        >
          {Array.from({ length: COPIES }, (_, copy) =>
            column.photos.map((photo, index) => (
              <Image
                key={`${copy}-${photo}`}
                alt=""
                className={`mb-3 w-full rounded-[22px] object-cover ${index === 1 ? "h-[310px]" : "h-[250px]"}`}
                height={620}
                src={addBasePath(`/brand/sign-in/${photo}.webp`)}
                width={460}
              />
            ))
          )}
        </div>
      ))}
    </div>
  );
}
