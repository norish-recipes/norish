# 06: Swipe and a switch that stays, on the iPhone

**What to build:** swiping between tabs, and the switch sticking under the floating buttons, on the iPhone, the Duo in both states and shared links. See the spec, "Getting between tabs".

**Blocked by:** 04, 05

**Status:** ready-for-agent

- [ ] First check the back gesture on the simulator: `fullScreenGestureEnabled: false` on any tab but the first must leave the edge swipe working and give the rest of the page to the tabs. If it doesn't, stop and report; no library patch.
- [ ] A swipe follows the finger with the neighbour beside it and settles on the app's spring. A flick or a long enough drag switches, anything less springs back.
- [ ] On the first tab a swipe to the right goes back, as today. On the others it goes to the previous tab.
- [ ] Vertical scrolling, the photo gallery, timer chips and row presses work as before. A drag never presses what it started on.
- [ ] Unfolded, the swipe works on the right column, and Ingredients stay still.
- [ ] The switch sticks below the floating buttons, readable over the page in light, dark and dish tint. On the Duo it stays clear of the side bar.
- [ ] Switching while stuck puts the start of the new tab right under the switch, without a jump, also when that tab is shorter.
- [ ] Mirrored in right to left. With Reduce Motion it switches without sliding. VoiceOver still changes tabs through the switch and never lands in a hidden panel.
- [ ] No frame drops on a long recipe in a Release build.
- [ ] **Tests:** unit tests for the settle and edge decisions, and Maestro swipes in `recipe-tabs.yaml` and `duo-recipe.yaml`, including back to the Library from the first tab.

## Comments
