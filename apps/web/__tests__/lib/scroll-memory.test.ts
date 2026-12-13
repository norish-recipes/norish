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

/** A scroll nothing but its event tells of, as by the native scrollbar or the browser itself. */
function scrollTold(top: number) {
  scrollWindow(top);
  dispatchEvent(new Event("scroll"));
}

/** Reloads /recipes/r1, left at 458, with room on its skeleton to scroll to `room`. */
async function reloadAt458(room: number) {
  await loadScrollMemory();
  history.pushState(null, "", "/recipes/r1");
  resizePage(1000);
  scrollWindow(458);
  dispatchEvent(new Event("pagehide"));
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    { type: "reload" } as unknown as PerformanceEntry,
  ]);
  const memory = await loadScrollMemory();

  resizePage(0);
  resizePage(room);

  return memory;
}

async function loadScrollMemory() {
  vi.resetModules();

  return import("@/lib/scroll-memory");
}

beforeEach(() => {
  maxScroll = 0;
  resized = undefined;
  scrollWindow(0);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(
    () => 800 + maxScroll
  );
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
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
  // Ends what a test left restoring.
  dispatchEvent(new Event("wheel"));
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

  it.each([
    { when: "before the place is reached", room: 300, to: 120 },
    { when: "after it is reached", room: 600, to: 120 },
    { when: "past it", room: 600, to: 550 },
  ])("leaves a reader who drags the scrollbar $when where they are", async ({ room, to }) => {
    const memory = await reloadAt458(room);

    memory.scrollOnArrival("/recipes/r1");
    scrollTold(to);
    expect(document.documentElement.style.overflowAnchor).toBe("");

    resizePage(1000);
    expect(scrollY).toBe(to);
  });

  it("leaves a reader who scrolled a reloaded page before it came alive where they are", async () => {
    const memory = await reloadAt458(600);

    scrollWindow(120);
    memory.scrollOnArrival("/recipes/r1");
    resizePage(1000);

    expect(scrollY).toBe(120);
  });

  it("lands a reload that the browser had already taken as far as its skeleton goes", async () => {
    const memory = await reloadAt458(149);

    scrollWindow(149);
    memory.scrollOnArrival("/recipes/r1");
    resizePage(1000);

    expect(scrollY).toBe(458);
  });

  it("holds the place through the browser's own scrolls: there, or as far as the page goes", async () => {
    const memory = await reloadAt458(600);

    memory.scrollOnArrival("/recipes/r1");
    scrollTold(458);
    resizePage(149);
    scrollTold(149);
    // The page can have grown by the time the event of a scroll before that comes.
    maxScroll = 300;
    dispatchEvent(new Event("scroll"));
    resizePage(1000);

    expect(scrollY).toBe(458);
  });

  it.each([300, 600, 1000])(
    "holds the place when the skeleton's shorter page grows to %i before it is measured",
    async (grown) => {
      const memory = await reloadAt458(600);

      memory.scrollOnArrival("/recipes/r1");
      scrollTold(458);
      // One commit replaces the skeleton, which clamps the scroll, and lengthens the page again.
      maxScroll = 149;
      scrollWindow(scrollY);
      maxScroll = grown;
      document.body.replaceChildren(document.createElement("main"));
      await Promise.resolve();
      dispatchEvent(new Event("scroll"));
      resizePage(1200);

      expect(scrollY).toBe(458);
    }
  );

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
