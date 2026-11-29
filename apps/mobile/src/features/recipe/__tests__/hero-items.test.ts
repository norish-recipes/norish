import { describe, expect, it } from "vitest";

import type { Item } from "../utils/hero-items";
import { heroItems } from "../utils/hero-items";

const where = (item: Item) => (item.kind === "youtube" ? item.videoId : item.path);

describe("heroItems", () => {
  it("lists the photos by order, then the videos", () => {
    const items = heroItems({
      images: [
        { image: "/b.jpg", order: 1 },
        { image: "/a.jpg", order: 0 },
      ],
      videos: [{ id: "v1", video: "/v.mp4", thumbnail: "/t.jpg", duration: 42, order: 0 }],
    } as Parameters<typeof heroItems>[0]);

    expect(items.map(where)).toEqual(["/a.jpg", "/b.jpg", "/v.mp4"]);
    expect(items[2]).toMatchObject({ kind: "video", poster: "/t.jpg", duration: 42 });
  });

  it("leads with the YouTube video, ahead of every photo", () => {
    const items = heroItems({
      youtubeVideoId: "dQw4w9WgXcQ",
      images: [{ image: "/a.jpg", order: 0 }],
      videos: [],
    } as unknown as Parameters<typeof heroItems>[0]);

    expect(items.map(where)).toEqual(["dQw4w9WgXcQ", "/a.jpg"]);
    expect(items[0]).toMatchObject({ kind: "youtube" });
  });

  it("is empty for a recipe with no media", () => {
    expect(heroItems({ images: [], videos: [], youtubeVideoId: null })).toEqual([]);
  });
});
