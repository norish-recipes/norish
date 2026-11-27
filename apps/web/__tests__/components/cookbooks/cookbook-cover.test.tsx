import CookbookCover from "@/components/cookbooks/cookbook-cover";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const fallbackMark = (container: HTMLElement) => container.querySelector("svg");

describe("a cookbook's cover", () => {
  it("shows its mark while the tiles have not painted, and after they all fail", () => {
    const { container } = render(<CookbookCover images={["/a.jpg", "/b.jpg"]} title="Baking" />);

    expect(fallbackMark(container)).not.toBeNull();

    // A failed tile reflows the mosaic, so each failure is fired on the tiles left.
    for (let img = container.querySelector("img"); img; img = container.querySelector("img")) {
      fireEvent.error(img);
    }

    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(fallbackMark(container)).not.toBeNull();
  });
});
