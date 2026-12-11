# 01: Live window metrics and side-bar clearance

**What to build:** every screen stays clear of the Duo's side bar, closed and unfolded, and layout follows folding live. This also adds the fold-split helper that later tickets use. See the spec, "The device" and "Implementation Decisions".

**Blocked by:** none

**Status:** done

- [x] Window metrics are read live; nothing freezes them at launch (`lib/home-indicator.ts`, `lib/use-tab-scroll.ts`, `components/sheet.tsx`).
- [x] On the simulator, find out whether iOS reports the side bar as a safe-area inset. Use it, or a measured inset keyed on window size, and note which in Comments.
- [x] A shared helper says whether the window is unfolded-wide and where the fold is (width / 2).
- [x] Tabs, the recipe screen, cook mode, Settings and sheets keep content clear of the side bar, closed and unfolded. Closed, cook mode's close button is no longer under the clock.
- [x] Closed, a long step in cook mode shows in full.
- [x] Check whether `app.json`'s portrait lock blocks unfolded landscape, and add only what is needed. Watch for the Search button stretching on unfold.
- [x] **Tests:** unit tests for the helpers. Screenshots of each tab closed and unfolded on the Duo simulator. Normal-iPhone Maestro flows unchanged.

## Comments

- iOS reports the side bar as the right safe-area inset (84, closed and unfolded landscape), so no measured inset. `lib/window-layout.ts` holds the window rules.
- `app.json` unchanged: despite `portrait`, the Duo's inner screen rotates to landscape. Sheets pad only where they reach the side bar (not unfolded).
- Closed (and unfolded landscape, until ticket 06) cook mode drops the next-step peek and shrinks the previous one; a longer step still scrolls.
- Maestro: closed flows pass from committed files. Unfolded landscape they can't: Maestro's iOS driver reports element frames offset, so taps miss. Not fixable in the flows.
- Review round 1: fixed 1-4 and 6-8. Not 5: the sheet header is not inset by the side bar (its buttons sit in that column), so the title has room; subtracting it would truncate titles. Only sheets pass a subtitle.
- Final pass: a fold keeps the sign-in form's input and the Calendar's top day; window-layout lost `fold`, `searchField`, `actionLine` and `searchFieldFloats` (now `barItems`) and gained `glassActionRest`/`glassActionEnd`, used by Settings pages and the Today control.
- Final pass: Search results draw one fade on the Duo; cook mode's Close has a label; tests share `__tests__/mocks/window-layout.ts`; `duo-bar-items` checks the badge on every page and a menu through a tick.
- Final pass: the expo-router holder pins its view's origin and takes that view's size; the search field's focus latch clears once its reselect settles.
- Final pass, not changed: a side-bar inset after rotation (UIKit's window reports upright insets at once, on-window providers converge), page-action leaks (none seen), placed nutrition labels (they are measured live).
- Open: Groceries opened first after rotating upright leaves the list switch 82 pt low until the list scrolls (the switch keeps the list's first, pre-adjustment scroll event).
- Fixed: a tab's scroll offset follows its bar's current bottom, so Groceries' switch rests in place when first opened after a rotation (`5b0861724`). On a fresh build every glass action draws, closed and unfolded.
- Open: JS safe-area providers get one `onInsetsChange` per launch; native sends correct values after rotations and folds but none reach JS (logged both sides). Calendar first opened after upright to landscape starts 53 pt low; window rules hide the rest.
- Device and Maestro: sign-in field row, input across folds, Calendar top day, one Search fade, no Cook on a pop to Search all hold; 9 closed flows pass 3 of 3. Hardware-keyboard × check not run (headless simulator).
