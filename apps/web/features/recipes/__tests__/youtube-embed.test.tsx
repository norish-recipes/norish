/**
 * A recipe's YouTube video leads the hero (ADR-0046) and never plays by
 * itself: until the reader presses play there is only YouTube's still, and
 * no player — so nothing is fetched from YouTube's player for a recipe
 * nobody watches.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import MediaCarousel, { buildMediaItems } from "@/features/recipes/components/media/media-carousel";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/features/recipes/components/media/image-lightbox", () => ({
  default: () => null,
}));

const ID = "dQw4w9WgXcQ";

afterEach(() => {
  Reflect.deleteProperty(document, "fullscreenEnabled");
});

describe("buildMediaItems", () => {
  it("puts the YouTube video ahead of the photos and videos", () => {
    const items = buildMediaItems({
      youtubeVideoId: ID,
      images: [{ image: "/recipes/r1/a.jpg", order: 0 }],
      videos: [{ video: "/recipes/r1/v.mp4", order: 0 }],
    });

    expect(items.map((item) => item.type)).toEqual(["youtube", "video", "image"]);
    expect(items[0]?.src).toBe(ID);
  });

  it("adds nothing for a recipe without one", () => {
    expect(buildMediaItems({ youtubeVideoId: null, images: [] })).toEqual([]);
  });
});

describe("the YouTube slide", () => {
  it("shows the still and no player until play is pressed", async () => {
    await act(async () => {
      render(<MediaCarousel items={buildMediaItems({ youtubeVideoId: ID })} />);
    });

    expect(screen.getByTestId("youtube-poster")).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "play" }));
    });

    const iframe = document.querySelector("iframe");

    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&playsinline=1&rel=0`
    );
  });

  it("offers the page fullscreen only once the video is playing", async () => {
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    const onActiveVideoFullscreenChange = vi.fn();

    await act(async () => {
      render(
        <MediaCarousel
          items={buildMediaItems({ youtubeVideoId: ID })}
          onActiveVideoFullscreenChange={onActiveVideoFullscreenChange}
        />
      );
    });

    expect(onActiveVideoFullscreenChange).toHaveBeenLastCalledWith(null);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "play" }));
    });

    expect(onActiveVideoFullscreenChange).toHaveBeenLastCalledWith(expect.any(Function));
  });
});
