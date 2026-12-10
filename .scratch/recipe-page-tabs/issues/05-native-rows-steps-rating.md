# 05: iPhone ingredient rows, steps and rating as drawn

**What to build:** the native counterpart of ticket 03. Cook mode (`cook-ingredients.tsx`, `cook-step-body.tsx`) follows through the shared `Line` and step line.

**Blocked by:** 03, 04

**Status:** done

- [x] `<amount> <unit> <name>` rows with aligned amount and unit columns (measured per recipe), the unit in the unit colour, and Unit Style respected. Notes come from the shared `nameAndNote`.
- [x] Steps have the numeral and "of N" on their own line. A done step greys and strikes through without a tick. Steps are set apart by space alone.
- [x] The step ingredient line fits as many whole names as the width allows, then "+N".
- [x] Rating under the title: your own stars filled, with the average and count beside them, and tapping rates.
- [x] Drawn details: Prep left and Cook right in the time bar, "1 portion" with labels under the segments in Nutrition, and a plain Manage pill.
- [x] Large text sizes still hold (the numeral line, the columns).
- [x] **Tests:** component tests for columns, a done step and fitted names. A Maestro flow rates from the header and marks a step done, run on the simulator, light and dark.

## Comments

Decided: columns are measured from a hidden `Ruler` (also used by the step line's fit); label placement moved to shared-react. At accessibility text sizes there are no columns: amount and unit take a line above the name. A done step also greys its photos, as web does. Stars keep the app's 34 pt (board 28).
Flow change: `timer-from-accessory` now scrolls the chip to the middle (the taller steps put it under the Cook bar). Six flows pass in light and dark on iPhone 18 Pro.
Seen, not changed: at the largest text size the floating timer capsule's time overflows the capsule (shell accessory, not part of this ticket). Long units ("tablespoons") wrap names hard, as ticket 03's open ask (b) says.

Review (range `8a43f8586..5f8e99d1b`; Standards Neon low, Spec Neon medium).
Fix:
1. Spec: first frame draws the rows without column widths, then snaps when the `Ruler` has measured.
2. Spec, bug: the fitted line keeps widths keyed by index when the names change (conversion, edit), sets state on every `onLayout` without an equality guard (also `split-bar.tsx:88`), and draws all names truncated before the first measure.
3. Spec: a step's VoiceOver label says "Step N" without "of N".
4. Standards: the fitted line's width formula (icon overlap, gap, "+N") is written in both apps.
5. Standards: the rating summary's guard and number format are written in both apps.
6. Standards: the same `ReadonlySet<number>` toggle helper three times in native.
7. Standards: 4-line JSDoc on `labelMargins`.
8. Standards: `ingredients-section.tsx` (388 lines) holds the rows and their measuring beside the section chrome; `Line` is exported for a test only.
9. Standards: split-bar geometry sits in `section-display.ts` beside note splitting and name fitting.
10. Standards: two tests define the same layout-measuring `Host` double.
Within the spec (reviewer's judgement, kept): a done step greys its photos; stars stay 34 pt.
Ask (Mike, not blocking): at accessibility text sizes amount and unit sit on a line above the name instead of in columns (columns leave no room for the name there). Kept as built.
Fix round (`7a0f357f6..ef9988439`): 1 `1f6ab987d`, 2 `cd2fcf7c9`, 3 `ef9988439` (`stepOfTotal`, 19 locales), 4 `44b7d4744` + `afeed2b82`, 5 `2f9cc56cd` + `9ad4a47e1`, 6 `e44b9a110` + `438b91d47`, 7 `7a0f357f6`, 8 `25547f051`, 9 `7a0f357f6` + `44b7d4744`, 10 `2f8989381`. Gates exit 0; web E2E `recipe-page-tabs` 7/7. Not run on a device in this round: the final pass's device check looks at first paint of the Ingredients tab, the step line after a unit conversion, and VoiceOver's "Step N of M".
