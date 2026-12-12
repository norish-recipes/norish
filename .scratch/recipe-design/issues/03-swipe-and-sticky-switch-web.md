# 03: Swipe and a switch that stays, on the web

**What to build:** touch swiping between tabs, and the switch sticking at the top. See the spec, "Getting between tabs".

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [x] A touch swipe on the tab's content goes to the neighbouring tab, with the content following the finger and the neighbour beside it. A short slow drag springs back, and the ends stop softly.
- [x] A vertical scroll never switches. A drag never ticks, opens or presses what it started on. Elements that scroll sideways keep their own drag.
- [x] It works on a phone, on a touch tablet's right column, and on a shared link. A mouse doesn't swipe and can still select text.
- [x] Mirrored in right to left. No sliding with reduced motion.
- [x] The switch sticks below the menu bar on desktop and at the safe area on phones, opaque on the page colour in light, dark and dish tint. Nothing shows above it.
- [x] Switching while stuck puts the start of the new tab right under the switch, also when that tab is shorter.
- [x] Nothing on the page scrolls sideways while a panel slides.
- [ ] **Tests:** E2E with touch for both directions, the spring back, a vertical scroll, a drag that starts on an ingredient row, and the switch in view after scrolling. The E2E suite runs Chromium only, so check mobile Safari on the simulator by hand.

## Comments

- A flick or 35% of the width switches. Starts within 24px of the screen's edge are the browser's. The switch sticks 0.5rem below the safe area, 6rem on desktop, 1rem on a shared desktop link.
- The scrolling ingredient rows repeat `touch-action`, as a scroll container cuts it off. Pointer capture past 10px keeps a drag from pressing buttons.
- The E2E spec passes (51/51, three repeats), including the automated part of the last box. Open: the mobile Safari check by hand, with the safe-area cover, which Chromium draws at 0px.
