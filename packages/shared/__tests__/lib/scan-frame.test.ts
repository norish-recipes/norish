import { describe, expect, it } from "vitest";

import { BARCODE_GONE_MS } from "@norish/shared/lib/barcode";
import { codeFollower, coverToView, scanFrame } from "@norish/shared/lib/scan-frame";

const AREA = { x: 0, y: 50, width: 400, height: 300 };

describe("scanFrame", () => {
  it("closes around a code with a small margin", () => {
    expect(scanFrame({ x: 100, y: 100, width: 200, height: 140 }, AREA)).toEqual({
      x: 92,
      y: 92,
      width: 216,
      height: 156,
    });
  });

  it("is never flatter than a bar code, where iOS reports a thin line", () => {
    expect(scanFrame({ x: 100, y: 200, width: 184, height: 2 }, AREA)).toEqual({
      x: 92,
      y: 141,
      width: 200,
      height: 120,
    });
    expect(scanFrame({ x: 100, y: 200, width: 184, height: 0 }, AREA)?.height).toBe(120);
  });

  it("stays at the start without a box, or for a code outside the viewfinder", () => {
    expect(scanFrame({ x: 0, y: 0, width: 0, height: 0 }, AREA)).toBeNull();
    expect(scanFrame({ x: 100, y: 400, width: 200, height: 100 }, AREA)).toBeNull();
    expect(scanFrame({ x: 100, y: 0, width: 200, height: 40 }, AREA)).toBeNull();
    expect(scanFrame({ x: 380, y: 100, width: 100, height: 60 }, AREA)).toBeNull();
  });
});

describe("coverToView", () => {
  it("maps a video wider than its view, cropped at the sides", () => {
    // The height decides: 720 px to 400, so 1280 px spans 711 and 156 px are cut off each side.
    const box = coverToView(
      { x: 640, y: 360, width: 360, height: 180 },
      { width: 1280, height: 720 },
      { width: 400, height: 400 }
    );

    expect(box.x).toBeCloseTo(200);
    expect(box.y).toBeCloseTo(200);
    expect(box.width).toBeCloseTo(200);
    expect(box.height).toBeCloseTo(100);
  });

  it("maps a video taller than its view, cropped at the top and bottom", () => {
    const box = coverToView(
      { x: 0, y: 640, width: 720, height: 100 },
      { width: 720, height: 1280 },
      { width: 400, height: 200 }
    );
    const scale = 400 / 720;

    expect(box.x).toBeCloseTo(0);
    expect(box.y).toBeCloseTo((200 - 1280 * scale) / 2 + 640 * scale);
    expect(box.width).toBeCloseTo(400);
    expect(box.height).toBeCloseTo(100 * scale);
  });

  it("leaves a code in the cropped part outside the view", () => {
    const box = coverToView(
      { x: 0, y: 0, width: 100, height: 60 },
      { width: 720, height: 1280 },
      { width: 400, height: 200 }
    );

    expect(scanFrame(box, { x: 0, y: 0, width: 400, height: 200 })).toBeNull();
  });
});

describe("codeFollower", () => {
  it("follows the newest code into view, without taking turns between two", () => {
    const follows = codeFollower();

    expect(follows("a", 0)).toBe(true);
    expect(follows("a", 400)).toBe(true);
    expect(follows("b", 500)).toBe(true);
    expect(follows("a", 520)).toBe(false);
    expect(follows("b", 540)).toBe(true);
    expect(follows("a", 560)).toBe(false);
  });

  it("goes back to the other code once the followed one is gone", () => {
    const follows = codeFollower();

    follows("a", 0);
    follows("b", 100);
    expect(follows("a", 900)).toBe(false);
    expect(follows("a", 1200)).toBe(true);
    expect(follows("a", 1300)).toBe(true);
  });

  it("takes a code back as gone once a scan would count it again", () => {
    const follows = codeFollower();

    follows("a", 0);
    follows("b", 500);
    expect(follows("a", BARCODE_GONE_MS)).toBe(true);
  });
});
