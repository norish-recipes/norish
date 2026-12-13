# 03: Swipe and a switch that stays, on the web

**What to build:** touch swiping between tabs, and the switch sticking at the top. See the spec, "Getting between tabs".

**Blocked by:** 01, 02

**Status:** done

- [x] A touch swipe on the tab's content goes to the neighbouring tab, with the content following the finger and the neighbour beside it. A short slow drag springs back, and the ends stop softly.
- [x] A vertical scroll never switches. A drag never ticks, opens or presses what it started on. Elements that scroll sideways keep their own drag.
- [x] It works on a phone, on a touch tablet's right column, and on a shared link. A mouse doesn't swipe and can still select text.
- [x] Mirrored in right to left. No sliding with reduced motion.
- [x] The switch sticks below the menu bar on desktop and at the safe area on phones, opaque on the page colour in light, dark and dish tint. Nothing shows above it.
- [x] Switching while stuck puts the start of the new tab right under the switch, also when that tab is shorter.
- [x] Nothing on the page scrolls sideways while a panel slides.
- [x] **Tests:** E2E with touch for both directions, the spring back, a vertical scroll, a drag that starts on an ingredient row, and the switch in view after scrolling. The E2E suite runs Chromium only, so check mobile Safari on the simulator by hand.

## Comments

- A flick or 35% of the width switches. Starts within 24px of the screen's edge are the browser's. The switch sticks 0.5rem below the safe area, 6rem on desktop, 1rem on a shared desktop link.
- The scrolling ingredient rows repeat `touch-action`, as a scroll container cuts it off. Pointer capture past 10px keeps a drag from pressing buttons.
- The E2E spec passes (51/51, three repeats), including the automated part of the last box. Open: the mobile Safari check by hand, with the safe-area cover, which Chromium draws at 0px.

### Review

1. Fast flick presses and throws: fixed in f612cbbc8. A drag of 10 to 15px also ticked its row, since Chromium still calls that a tap; fixed there too.
2. Tab changed from outside mid-drag: fixed in f612cbbc8.
3. Second finger: not a bug, motion's `addPointerEvent` drops non-primary touches. The rewrite in f612cbbc8 follows one pointer id itself; tests for a second finger and a pinch in 34c905e12.
4. Blank tail on a shorter tab: fixed in 9eb9c2b77. It reserves one viewport less the switch's place, until the page can lose it without moving.
5. Page loaded scrolled: not a bug, motion's `scrollInfo` ends its setup with `frame.read(listener, false, true)`, which reports the position on mount. The new test passed on the old code too (34c905e12).
6. Skeleton switch: held, it stuck at 1rem where the app's page sticks at 6rem. Fixed in 5088f747e: the skeleton now sticks as its page does, ingredients included.
7. Settle decision untested: pure `swipedTo` in f612cbbc8, unit tests in e7060978f.
8. Missing E2E cases: added in 34c905e12.
9. Assertions on slots and transforms: fixed in 4f932c4e4.
10. Sleeps: the remaining ones only pace synthetic touches, now named constants, in 4f932c4e4.
11. Magic numbers: named in f612cbbc8 and 4f932c4e4.
12. Duplicated E2E helpers: one each in 4f932c4e4.
13. Reserve and "stuck" disagree: held, a switch exactly at its sticking place reserved nothing and jumped 299px. Fixed in 3ca6960c3, test in 6a03b674f.
14. A drag that ends without pointerup or pointercancel: held, the panels stayed half dragged. Fixed in cfe7fb800, tests for a lost capture and a hidden page in 6a03b674f.
- Gatekeeper: closed with the Tests box open on one point only, the mobile Safari check by hand; it runs in the simulator pass at the end of the set.
- Gatekeeper, mobile Safari by hand on the simulator (2026-12-13): swiping, the sticking switch, dark mode and the dish tint pass. Left for Mike: Safari's status bar band is the plain page colour, not the tint, so the photo does not reach under it; the floating Cook button covers part of the first tab at the top of the page; a long ingredient name drops under its amount.
