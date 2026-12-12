# 06: Swipe and a switch that stays, on the iPhone

**What to build:** swiping between tabs, and the switch sticking under the floating buttons, on the iPhone, the Duo in both states and shared links. See the spec, "Getting between tabs".

**Blocked by:** 04, 05

**Status:** ready-for-agent

- [ ] First check the back gesture on the simulator: `fullScreenGestureEnabled: false` on any tab but the first must leave the edge swipe working and give the rest of the page to the tabs. If it doesn't, stop and report; no library patch.
- [x] A swipe follows the finger with the neighbour beside it and settles on the app's spring. A flick or a long enough drag switches, anything less springs back.
- [x] On the first tab a swipe to the right goes back, as today. On the others it goes to the previous tab.
- [x] Vertical scrolling, the photo gallery, timer chips and row presses work as before. A drag never presses what it started on.
- [x] Unfolded, the swipe works on the right column, and Ingredients stay still.
- [x] The switch sticks below the floating buttons, readable over the page in light, dark and dish tint. On the Duo it stays clear of the side bar.
- [x] Switching while stuck puts the start of the new tab right under the switch, without a jump, also when that tab is shorter.
- [x] Mirrored in right to left. With Reduce Motion it switches without sliding. VoiceOver still changes tabs through the switch and never lands in a hidden panel.
- [ ] No frame drops on a long recipe in a Release build.
- [x] **Tests:** unit tests for the settle and edge decisions, and Maestro swipes in `recipe-tabs.yaml` and `duo-recipe.yaml`, including back to the Library from the first tab.

## Comments

- Back gesture: the page is the first screen of a nested stack, so `fullScreenGestureEnabled: false` only works on the stacks around it (`useFullPageBack`). No simulator tool can make an edge swipe, not even on a plain UIKit app. The recogniser's state says the edge swipe stays on and the full-page one is off. **Open:** one real finger on a phone, hence no tick.
- Frames: scrolling a long recipe has as many late frames as the build before this ticket, and a swipe 0 to 2, at 60 fps in the simulator. **Open:** a real phone, hence no tick.
- The rule for where a swipe ends moved to `@norish/shared-react/recipes`, so the web and the app use one.
- Unfolded and scrolled far down, a switch takes the page back to where the switch sticks, as in the prototype. Ingredients don't slide, but their pinned card comes down with the page and the photo shows again.
- Sideways drags on the unfolded Ingredients press nothing now; they used to tick a row.
- Not fixed: `calendar-drag.yaml` fails on the closed Duo, as its fixed start point misses the row there. By hand the drag works.
