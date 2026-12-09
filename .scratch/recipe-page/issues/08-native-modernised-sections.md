# 08: Modernised sections on native

**What to build:** the native sections and the pinned top, as picked in ticket 01, matching ticket 07.

**Blocked by:** 01, 04

**Status:** ready-for-agent

- [x] Each section matches its picked direction and reads the same as on web.
- [x] Cook mode follows: `cook-ingredients.tsx` uses the picked ingredient rows, and `cook-step-slot.tsx` lists each step's Step Ingredients as the page does.
- [x] The canvas is indicative: sizes, spacing, type and colours come from the app's own components and tokens wherever they differ.
- [x] **Tests:** the native section tests follow, checked on the simulator.

## Comments

- 2026-12-09, native build (089da85cf, 32a60a0a4, 4b2084ab3): nutrition rows, recipe times and stored-nutrition reading moved to shared-react (`nutritionDetails`, `recipeTimes`, `nutritionValues`, `nutritionShown`, 778d61fa0); web uses them too.
- Departs from web/canvas: steps use a numeral column instead of a floated drop cap; no "values for N portions" line (the stepper already says it); a left-out line in Details doesn't open an ingredient panel; cards are plain `bg-surface` and only chips keep the dish tint; Cookbooks' Manage is a `PillButton`.
- The cook mode peek's Step Ingredients line isn't pressable: a press on a peek pages to that step, as before. An open list in the current step scrolls inside the step's slot.
- Largest Dynamic Type: titles, section names, step numerals, kcal and Arrange row names stop at 1.5×; `Pill`, `PillButton`, cookbook and timer chips, steppers, Segmented, the glance bar and the accessory's action at 2× (`apps/mobile/src/lib/text-scale.ts`), and `Pill` and timer chips grow taller rather than clip; at accessibility sizes the ingredient amount moves to its own line under the name. A long unit word ("tablespoons") can still split at AX5.
- Arrange sheet: the faint band at the Provenance/Source join is still there, on the card's side edges only. The last row's slice in `card-slice.tsx` has `border-t` and `rounded-b-[22px]` on one view, and iOS bends the ends of that top border down along the rounded sides for about 5 pt. This is pre-existing and left unchanged.
- Docs (ticket 09): ADR-0023's tint wording (cards no longer take the dish tint on native) and the glossary's Glance Bar wording.
