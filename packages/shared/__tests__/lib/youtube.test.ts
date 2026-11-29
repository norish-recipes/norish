import { describe, expect, it } from "vitest";

import {
  isYouTubePlaceholderStill,
  parseYouTubeVideoId,
  youtubeEmbedUrl,
  youtubeThumbnailUrls,
  youtubeWatchUrl,
} from "@norish/shared/lib/youtube";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeVideoId", () => {
  it.each([
    ID,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `http://m.youtube.com/watch?feature=share&v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1`,
    `https://www.youtube.com/live/${ID}`,
    `youtube.com/watch?v=${ID}`,
    `  youtu.be/${ID}  `,
  ])("finds the video in %s", (input) => {
    expect(parseYouTubeVideoId(input)).toBe(ID);
  });

  it.each([
    "",
    "   ",
    null,
    undefined,
    "not a link",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/@somechannel",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=short",
    `https://vimeo.com/${ID}`,
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `javascript:alert(1)//youtu.be/${ID}`,
    "dQw4w9WgXc", // ten characters
  ])("finds no video in %s", (input) => {
    expect(parseYouTubeVideoId(input)).toBeNull();
  });
});

describe("YouTube addresses", () => {
  it("builds the privacy-enhanced embed, the watch page and the thumbnail", () => {
    expect(youtubeEmbedUrl(ID)).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&playsinline=1&rel=0`
    );
    expect(youtubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(youtubeThumbnailUrls(ID)).toEqual({
      large: `https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`,
      fallback: `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
    });
  });

  it("tells YouTube's 120x90 placeholder for a missing size from a real still", () => {
    expect(isYouTubePlaceholderStill(120)).toBe(true);
    expect(isYouTubePlaceholderStill(1280)).toBe(false);
    expect(isYouTubePlaceholderStill(480)).toBe(false);
    expect(isYouTubePlaceholderStill(0)).toBe(false);
  });
});
