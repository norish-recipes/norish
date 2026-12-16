/** A box on screen or in a picture: its top-left corner and size. */
export type Rect = { x: number; y: number; width: number; height: number };

/** Room left around a code inside its frame. */
const MARGIN = 8;
/** A frame is never flatter than a pack's bar code; iOS reports EAN codes as a thin line. */
const MIN_HEIGHT_SHARE = 0.6;
/** How long a code may go unseen before it counts as gone. */
export const CODE_GONE_MS = 1000;

/** The frame around a code read at `box`, or null where it has no box or lies outside `area`. */
export function scanFrame(box: Rect, area: Rect): Rect | null {
  if (box.width <= 0) return null;
  const centreX = box.x + box.width / 2;
  const centreY = box.y + box.height / 2;

  if (centreX < area.x || centreX > area.x + area.width) return null;
  if (centreY < area.y || centreY > area.y + area.height) return null;
  const width = box.width + 2 * MARGIN;
  const height = Math.max(box.height + 2 * MARGIN, width * MIN_HEIGHT_SHARE);

  return { x: centreX - width / 2, y: centreY - height / 2, width, height };
}

/** A box in a video's pixels where the video fills `view` as CSS `object-fit: cover` does. */
export function coverToView(
  box: Rect,
  video: { width: number; height: number },
  view: { width: number; height: number }
): Rect {
  const scale = Math.max(view.width / video.width, view.height / video.height);
  const left = (view.width - video.width * scale) / 2;
  const top = (view.height - video.height * scale) / 2;

  return {
    x: left + box.x * scale,
    y: top + box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

/** Which code the frame follows, asked for each code read: the one it follows while it stays in
 * view, else the newest to come into view, so two codes at once don't take turns. */
export function codeFollower() {
  const lastSeen = new Map<string, number>();
  let followed: string | null = null;

  return (code: string, now: number): boolean => {
    const seen = (key: string | null) => {
      const at = key === null ? undefined : lastSeen.get(key);

      return at !== undefined && now - at <= CODE_GONE_MS;
    };
    const follows = code === followed || !seen(code) || !seen(followed);

    lastSeen.set(code, now);
    if (follows) followed = code;

    return follows;
  };
}
