# 06: Swipe and a switch that stays, on the iPhone

**What to build:** swiping between tabs, and the switch sticking under the floating buttons, on the iPhone, the Duo in both states and shared links. See the spec, "Getting between tabs".

**Blocked by:** 04, 05

**Status:** done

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

### Review

1. A sliding Ingredients was too wide: `63c497d20`. On the closed Duo no sliding tab shows under the side bar any more, and the next tab waits right beside it.
2. A fold while a swipe settles: `b091a947d`. Every end of a swipe goes through `restOn`.
3. A tap after a drag past the last tab: `b091a947d`, same path.
4. Scroll and reserve split out as `use-stuck-switch.ts`, its release rule tested: `d271c8c59`.
5. One `tabDistance`, and `panelOffset` reads the places itself: `b091a947d`.
6. The literal 16 is `tabSwitch.gap`: `63c497d20`.
7. The three-line comment: `b091a947d`.
8. Panels found by role, and checked for what assistive technology reaches: `1dad17605`.
9. The unfolded Ingredients' offset is tested on `panelOffset`: `b091a947d`.
10. The pan's limits are named and tested by name, as the mock has no recogniser: `b091a947d`.
11. `duo-recipe.yaml` swipes in the right column: `f97db1825`. Not run there: unfolded, Maestro's taps miss on this simulator from sign-in on. By hand the swipes work.

- Folding shut in the middle of a swipe is covered by unit tests only, as no simulator tool can swipe and fold at once unfolded. Unfolding mid-swipe was checked by hand.
- Decided, not changed: the settle rule stays shared with the web, and the two open boxes wait for a real phone.
- Not from this ticket: in forced right to left, unfolding a running app blows iOS's Search button up over the page. The build before these fixes does it too.

### Review, second round

1. The height kept for a short tab: `5d5499f40`. It is taken only while the switch sticks, and goes once the page is no longer scrolled past the tab's end or is at its top. A drag no longer takes it, so unfolded a longer tab was cut off while it slid in beside a short one: `2d1bd7a94`.
2. It held: a tap on a tab further away during a swipe blanked the tabs until the next render. The tab being left now stays in its place until then: `22ac8cfbd`.
3. It held: a sliver of the leaving tab showed at the top under the side bar. The strip still starts at the photo's end, as a higher start would cut into the photo at rest. The switch's own ground now reaches under the side bar: `9496ac742`.
4. One `past` for how far the page is past the switch: `6d8075181`.
5. The page margin comes from `useWindowLayout()`: `daee0293d`.
6. The Duo flow's header is two lines: `e461a0906`.

- Decided: a switch never moves the page, stuck or not. A tab too short for where the page rests keeps exactly the height that takes, until the page is scrolled back up far enough; at the top it keeps none. This replaces the rule in point 1: `dfa760c66`.

### Review, third round

The height kept for a short tab is one number now, decided by `keptTabHeight` in `@norish/shared-react/recipes` for both apps: `dcb753b2d`. It only goes down, except on a switch.

1. A blank tail after scrolling partway back up: `9b146e1f7`.
2. A stale height after a fold or an unfold: `9b146e1f7`. It never grows on an unfold, so a page that rested on it can move to the tab's own end.
3. Web, partly scrolled, pulled back by a shorter tab: `36cd314a5`.
4. The release is tested on the function: `dcb753b2d`, and through the hook: `9b146e1f7`.
5. `useStuckSwitch` is `useKeptTabHeight`, and the test with the unnamed numbers is gone: `9b146e1f7`.

- Found on the way: a reload of a scrolled page landed where its skeleton ended, in about a third of the E2E runs, also before this round: `909587951`.

### Review, fourth round

1. A height thrown away when a swipe showed its tab: `677aff1ee`. Every render now measures the drawn tabs, as iOS sends no layout event for a tab that comes back at the height it had.
2. A render for every point of scroll while a height is kept: `e3d6e7858`. A switch's render sets the height, the UI thread lowers it, and one render clears it.
3. Web, the page laid out more than once per scroll event: `6ccde9b4e`.
4. Web, a reader pulled back to the remembered place: `595adbef9`. It still holds through the skeleton's swap, and only the reader's own scroll ends it, told by position.

- Decided, not changed: the web measures its room with the large viewport (`lvh`), so a phone browser with its bars showing keeps up to a bar's height more. The bars collapse as the reader scrolls.
- Found on the way: the photo is a button around the Actions button, so the editor's slide test pressed the photo: `30d219e29`.
- Closed by the gatekeeper with two boxes open for Mike's phone: the edge swipe back off the first tab, and frames on a long recipe. The fourth round's fixes get no review of their own; the whole-branch review covers that range.
- Open for the final pass: the web photo is a button with the Actions button inside it (since ticket 01); unfolding the running app can blow iOS's Search button up over the page, seen on the simulator in both directions.
