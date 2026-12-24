import type { PantryPhotoBox } from "@norish/shared/contracts";

interface Size {
  width: number;
  height: number;
}

/** A photo at its largest inside `room`, all of it. */
export function wholePhoto(photo: Size, room: Size): Size {
  const scale = Math.min(room.width / photo.width, room.height / photo.height);

  return { width: photo.width * scale, height: photo.height * scale };
}

/** Where a box, in shares of its photo, is on that photo drawn at `shown`. */
export const boxFrame = ({ left, top, right, bottom }: PantryPhotoBox, shown: Size) => ({
  left: left * shown.width,
  top: top * shown.height,
  width: (right - left) * shown.width,
  height: (bottom - top) * shown.height,
});
