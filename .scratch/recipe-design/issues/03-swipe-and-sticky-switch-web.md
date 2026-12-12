# 03: Swipe and a switch that stays, on the web

**What to build:** touch swiping between tabs, and the switch sticking at the top. See the spec, "Getting between tabs".

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] A touch swipe on the tab's content goes to the neighbouring tab, with the content following the finger and the neighbour beside it. A short slow drag springs back, and the ends stop softly.
- [ ] A vertical scroll never switches. A drag never ticks, opens or presses what it started on. Elements that scroll sideways keep their own drag.
- [ ] It works on a phone, on a touch tablet's right column, and on a shared link. A mouse doesn't swipe and can still select text.
- [ ] Mirrored in right to left. No sliding with reduced motion.
- [ ] The switch sticks below the menu bar on desktop and at the safe area on phones, opaque on the page colour in light, dark and dish tint. Nothing shows above it.
- [ ] Switching while stuck puts the start of the new tab right under the switch, also when that tab is shorter.
- [ ] Nothing on the page scrolls sideways while a panel slides.
- [ ] **Tests:** E2E with touch for both directions, the spring back, a vertical scroll, a drag that starts on an ingredient row, and the switch in view after scrolling. The E2E suite runs Chromium only, so check mobile Safari on the simulator by hand.

## Comments
