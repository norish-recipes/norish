import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A window whose scroll clamps to the page's height, and a body whose resizes the test fires.
let maxScroll = 0;
let resized: (() => void) | undefined;

function scrollWindow(top: number) {
  vi.stubGlobal("scrollY", Math.max(0, Math.min(top, maxScroll)));
}

function resizePage(max: number) {
  maxScroll = max;
  scrollWindow(scrollY);
  resized?.();
}

async function loadScrollMemory() {
  vi.resetModules();

  return import("@/lib/scroll-memory");
}

beforeEach(() => {
  maxScroll = 0;
  resized = undefined;
  scrollWindow(0);
  vi.stubGlobal("scrollTo", (_x: number, top: number) => scrollWindow(top));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {
        resized = undefined;
      }
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
  document.documentElement.style.overflowAnchor = "";
});

describe("scroll memory", () => {
  it("holds a back arrival where it was left while the page under it is replaced", async () => {
    const memory = await loadScrollMemory();

    history.pushState(null, "", "/recipes/r1");
    resizePage(1000);
    scrollWindow(458);
    dispatchEvent(new Event("scroll"));
    history.pushState(null, "", "/cookbooks/c1");
    memory.arriveWhereLeft("/recipes/r1");
    history.pushState(null, "", "/recipes/r1");

    // Its skeleton is tall enough to reach the place; the page that replaces it starts shorter.
    resizePage(600);
    memory.scrollOnArrival("/recipes/r1");
    expect(scrollY).toBe(458);
    // The browser's scroll anchoring would follow the skeleton's lines into the page.
    expect(document.documentElement.style.overflowAnchor).toBe("none");

    resizePage(300);
    resizePage(1000);
    expect(scrollY).toBe(458);

    dispatchEvent(new Event("wheel"));
    expect(document.documentElement.style.overflowAnchor).toBe("");
  });

  it.each([
    { navigation: "reload", path: "/recipes/r1", lands: 458 },
    { navigation: "navigate", path: "/recipes/r1", lands: 149 },
    { navigation: "reload", path: "/recipes/r2", lands: 149 },
  ])("lands a $navigation of $path at $lands", async ({ navigation, path, lands }) => {
    await loadScrollMemory();
    history.pushState(null, "", "/recipes/r1");
    resizePage(1000);
    scrollWindow(458);
    dispatchEvent(new Event("pagehide"));

    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { type: navigation } as unknown as PerformanceEntry,
    ]);
    const memory = await loadScrollMemory();

    // The browser restores what the skeleton has room for, then the page replaces it.
    history.pushState(null, "", path);
    resizePage(149);
    memory.scrollOnArrival(path);
    resizePage(1000);

    expect(scrollY).toBe(lands);
  });

  it("leaves a page that arrives at its top to scroll itself", async () => {
    const memory = await loadScrollMemory();

    memory.arriveAtTop("/calendar", false);
    history.pushState(null, "", "/calendar");
    resizePage(1000);
    memory.scrollOnArrival("/calendar");
    scrollWindow(200);
    resizePage(1200);

    expect(scrollY).toBe(200);
  });
});
