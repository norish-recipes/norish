import { HEADER_TITLE_MAX_WIDTH, headerTitleWidth } from "@/lib/header-title";
import { describe, expect, it } from "vitest";

describe("headerTitleWidth", () => {
  it("keeps its widest on a bar with room to spare", () => {
    expect(headerTitleWidth(402, 0, "Done")).toBe(HEADER_TITLE_MAX_WIDTH);
  });

  it("narrows to stay clear of a crowded right side", () => {
    const crowded = headerTitleWidth(402, 1, "Copy link");

    expect(crowded).toBeLessThan(HEADER_TITLE_MAX_WIDTH);
    // Centred, it ends before the right side's items start.
    expect((402 + crowded) / 2).toBeLessThanOrEqual(402 - 16 - (44 + 8) - (9 * 9 + 32));
  });

  it("never goes below nothing on a very narrow bar", () => {
    expect(headerTitleWidth(200, 1, "A long confirm label")).toBe(0);
  });
});
