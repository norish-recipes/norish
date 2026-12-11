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
- Final pass, fixed (`eeef131cb`, `357a126b7`): window rules read the root provider's insets and frame. A native tab's own provider adds its bar (bottom 139 upright) and goes unmeasured off-window, so a tab kept pre-turn insets until shown; Calendar latched its opening on them (the 54 pt). On-screen providers always got their events: the "one per launch" note above was wrong. `useWindowDimensions` lands a render before the insets, so the layout takes the size from the provider.
- Final pass, fixed (`2269ed45f`): closed, Sign in keeps the rest state's 52 pt between NoraID and the server chip with the keyboard up (was 0).
- Device: Calendar, Groceries, Search, Recipes, a pushed recipe and Settings first opened after each turn and fold show the right layout; upright has no 84 pt strip and the Today control sits over the accessory again; half-open cook still splits. Maestro (closed): `duo-bar-items`, `duo-groceries-calendar`, `duo-cook`, `duo-settings`, `sign-out` pass. Six gates green.
- Open: a turn re-opens the Calendar on its top shown day, which counts rows under the glass bar, so it lands a page before today's.
- Screenshot pass, fixed: closed, a timer row's buttons wrap under its name (`2cab5ba21`); a cookbook's cover (`d55452826`) and the Calendar list's soft top edge (`1f97fd683`) run under the side bar; unfolded, Connect and the other wall-less signed-out pages keep the form column's width (`ca39b4f73`); the photo viewer's Close sits under the side-bar status where cook mode's does (`807d8cc1c`).
- Screenshot pass, matches the boards: the timer badge over the clock (CoverCook), no Calendar title closed or upright (today's iPhone page), no selection mark in Settings' list (SettingsPreferences), Sign up closed scrolls to its server chip as on a short iPhone. The wide Cook (Add recipe's 170 pt) did not reproduce in six paths; retaken shots show 124 pt, right-aligned.
- Open (native): unfolded, Settings' right-pane navigation bar now spans y 24-82, so its title sits ~7 pt below the left pane's (aligned in ticket 08's shots). Search's last scope chip: the text fades, but the system glass rim draws over the fade; a true fade needs a mask view (new native dependency).
- Final pass, fixed (`8233eb00d`): the Settings title offset was never native or a regression (ticket 08's shots already show it). The left pane centred "Settings" in 0-82, but iOS's bar spans 24-82 and centres its title at 48. Now both titles start at y 37.7, open and half-open.
- Final verification: six gates green; Duo closed Maestro: all 9 flows pass. iPhone 17: 45 of 53 non-Duo flows pass, including `cook-mode`, `sign-out`, `recipe-tabs` and the `pressKey: Enter` subflows.
- iPhone 17, not the branch: 3 import flows (this backend refuses loopback URLs: no `ALLOW_PRIVATE_ADDRESSES`); `pantry-add-from-sheet` (the real catalogue knows tahini); `calendar-remove` (Remove sits in the sheet's Actions menu, and neither file changed here); `server-chip` (Maestro's `hideKeyboard` swipes at y 437 and lands on "Sign up", whose position is unchanged from base).
- Open: `search-close-keyboard` failed 1 of 2: the × left the keyboard up twice. Likely `3940fe9fc`, which releases the focus latch two run-loop turns after the reselect, before a late refocus. `timer-from-accessory` fails 2 of 2: cook mode shows from the timers sheet but its accessibility tree is empty. The cause is not found and needs a base build to bisect.
- Final pass, fixed (`c3570264e`): the search tab's refocus is a main-queue block the reselect's `setSelectedTab:` enqueues; the latch's release was queued before it, so it never refused anything and the keyboard stayed up whenever the search had re-presented first. The release now follows the reselect. `search-close-keyboard` 5 of 5 on the iPhone 17, `duo-search` 3 of 3 closed.
- Final pass, fixed (`f65d64f8c`): a timer row or notification opened cook mode inline in the Recipes stack with no recipe under it (base too: depth 53); the cook stack, `FullScreenWindow` and the steps' marker took the tree past XCTest's ~60-level snapshot, so Maestro saw it empty. `withAnchor` puts the recipe under it and cook mode presents as a modal.
- iPhone 17, confirmed on the base's JS: the 3 import flows, `pantry-add-from-sheet`, `calendar-remove` and `server-chip` fail at the same step there; not the branch.
