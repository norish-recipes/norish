import type { VirtualItem } from "@tanstack/react-virtual";

import { stripBasePath } from "@norish/shared/lib/base-path";

// The window's last scrollY on each path.
const scrollTops = new Map<string, number>();
// A virtual list's measured rows by list key, so a revisit lays out at the remembered height.
const listRows = new Map<string, VirtualItem[]>();
// Where the navigation in flight should land and which way it slides in, set by its link.
let arrival: { path: string; top: number; back: boolean; reload?: boolean } | null = null;

/** Where a page was as it unloaded, for its reload. */
const UNLOADED_AT_KEY = "norish.unloaded-at";

const READER_INPUT = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

if (typeof window !== "undefined") {
  addEventListener("scroll", () => scrollTops.set(stripBasePath(location.pathname), scrollY), {
    passive: true,
  });
  addEventListener("pagehide", () => {
    const unloaded = { path: stripBasePath(location.pathname), top: scrollY };

    try {
      sessionStorage.setItem(UNLOADED_AT_KEY, JSON.stringify(unloaded));
    } catch {
      // Without storage the browser's own restoring is all a reload gets.
    }
  });
  arrival = reloadArrival();
}

// The browser restores a reload's scroll once, which its skeleton is often too short for.
function reloadArrival(): typeof arrival {
  const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];

  if (entry?.type !== "reload") return null;
  try {
    const unloaded = JSON.parse(sessionStorage.getItem(UNLOADED_AT_KEY) ?? "null") as {
      path: string;
      top: number;
    } | null;

    return unloaded && unloaded.top > 0 ? { ...unloaded, back: false, reload: true } : null;
  } catch {
    return null;
  }
}

const pathOf = (href: string) => new URL(href, location.href).pathname;

/** Where the reader last left `path`, if they have been there. */
export function lastScrollTop(path: string): number | undefined {
  return scrollTops.get(path);
}

export function rememberListRows(key: string, rows: VirtualItem[]) {
  listRows.set(key, rows);
}

export function rememberedListRows(key: string): VirtualItem[] | undefined {
  return listRows.get(key);
}

/** For a link's `onNavigate`: its page opens at the top, sliding in from the left if `back`. */
export function arriveAtTop(href: string, back: boolean) {
  arrival = { path: pathOf(href), top: 0, back };
}

/** For a back link's `onNavigate`: the page it opens returns to where the reader left it. */
export function arriveWhereLeft(href: string) {
  const path = pathOf(href);

  arrival = { path, top: scrollTops.get(path) ?? 0, back: true };
}

/** Whether the page committing at `pathname` was opened by a link going back. */
export function arrivesBack(pathname: string) {
  return arrival?.path === pathname && arrival.back;
}

/** Scrolls a page that just committed to where its link asked, and returns the cleanup. */
export function scrollOnArrival(pathname: string): (() => void) | undefined {
  const target = arrival;

  arrival = null;
  if (target?.path !== pathname) return;
  // A reload the browser hasn't restored is at the top; anywhere else but the place, or as near it
  // as the page goes, the reader scrolled before the page came alive.
  if (target.reload && scrollY > 0 && !isAt(target.top) && !isAt(scrollEnd())) return;

  return scrollWhenReachable(target.top);
}

/** The furthest the page can scroll now. */
const scrollEnd = () =>
  document.documentElement.scrollHeight - document.documentElement.clientHeight;
// A scroll position is rounded, and the end's parts are too.
const isAt = (top: number) => Math.abs(scrollY - top) <= 1;

// A page can arrive as its loading.tsx skeleton, whose heights are not the page's: it scrolls down
// to the place whenever the page grows, with anchoring off, until the reader scrolls themselves.
function scrollWhenReachable(top: number) {
  const root = document.documentElement;

  scrollTo(0, top);
  if (top === 0) return;

  let end = scrollEnd();
  const hold = () => {
    if (scrollY < top - 1) scrollTo(0, top);
    end = scrollEnd();
  };
  const resizes = new ResizeObserver(hold);
  // A page swapped in shorter and then lengthened clamps the scroll before any resize is told;
  // this comes ahead of that clamp's scroll event.
  const changes = new MutationObserver(hold);
  // A scroll to the place or to the page's end is ours or the browser's. The end is also the last
  // one seen, as the page can grow before the event comes.
  const onScroll = () => {
    if (!isAt(top) && !isAt(end) && !isAt(scrollEnd())) stop();
  };
  const stop = () => {
    resizes.disconnect();
    changes.disconnect();
    root.style.overflowAnchor = "";
    removeEventListener("scroll", onScroll);
    for (const type of READER_INPUT) removeEventListener(type, stop);
  };

  root.style.overflowAnchor = "none";
  resizes.observe(document.body);
  changes.observe(document.body, { childList: true, subtree: true });
  addEventListener("scroll", onScroll, { passive: true });
  for (const type of READER_INPUT) addEventListener(type, stop, { passive: true });

  return stop;
}
