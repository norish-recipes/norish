import { describe, expect, it } from "vitest";

import { boxFrame, wholePhoto } from "../utils/photo-frame";

const room = { width: 400, height: 300 };
const box = { left: 0.1, top: 0.2, right: 0.5, bottom: 0.8 };

describe("a photo and its boxes on screen", () => {
  it.each([
    ["landscape", { width: 1568, height: 784 }, { width: 400, height: 200 }, [40, 40, 160, 120]],
    ["portrait", { width: 1176, height: 1568 }, { width: 225, height: 300 }, [22.5, 60, 90, 180]],
    [
      "far taller than its room",
      { width: 100, height: 1000 },
      { width: 30, height: 300 },
      [3, 60, 12, 180],
    ],
    [
      "smaller than its room",
      { width: 40, height: 30 },
      { width: 400, height: 300 },
      [40, 60, 160, 180],
    ],
  ])("%s: whole, its box where the thing is", (_, photo, shown, place) => {
    const drawn = wholePhoto(photo, room);

    expect(drawn.width).toBeCloseTo(shown.width);
    expect(drawn.height).toBeCloseTo(shown.height);
    const { left, top, width, height } = boxFrame(box, drawn);

    [left, top, width, height].forEach((side, at) => expect(side).toBeCloseTo(place[at]!));
  });
});
