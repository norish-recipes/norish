# 08: Modernised sections on native

**What to build:** the native sections and the pinned top, as picked in ticket 01, matching ticket 07.

**Blocked by:** 01, 04

**Status:** done

- [x] Each section matches its picked direction and reads the same as on web.
- [x] Cook mode follows: `cook-ingredients.tsx` uses the picked ingredient rows, and `cook-step-slot.tsx` lists each step's Step Ingredients as the page does.
- [x] The canvas is indicative: sizes, spacing, type and colours come from the app's own components and tokens wherever they differ.
- [x] **Tests:** the native section tests follow, checked on the simulator.

## Comments

- 2026-12-09, native build (089da85cf, 32a60a0a4, 4b2084ab3): nutrition rows, recipe times and stored-nutrition reading moved to shared-react (`nutritionDetails`, `recipeTimes`, `nutritionValues`, `nutritionShown`, 778d61fa0); web uses them too.
- Steps read as on web: the numeral starts the step text, which wraps under it, and space alone sets steps apart.
- Departs from web/canvas: no "values for N portions" line (the stepper already says it); a left-out line in Details doesn't open an ingredient panel; cards are plain `bg-surface` and only chips keep the dish tint; Cookbooks' Manage is a `PillButton`.
- The cook mode peek's Step Ingredients line isn't pressable: a press on a peek pages to that step, as before. An open list in the current step scrolls inside the step's slot.
- Largest Dynamic Type: titles, section names, step numerals, kcal and Arrange row names stop at 1.5×; `Pill`, `PillButton`, cookbook and timer chips, steppers, Segmented, the glance bar and the accessory's action at 2× (`apps/mobile/src/lib/text-scale.ts`), and `Pill` and timer chips grow taller rather than clip; at accessibility sizes the ingredient amount moves to its own line under the name. A long unit word ("tablespoons") can still split at AX5.
- Arrange sheet: the faint band at the Provenance/Source join is still there, on the card's side edges only. The last row's slice in `card-slice.tsx` has `border-t` and `rounded-b-[22px]` on one view, and iOS bends the ends of that top border down along the rounded sides for about 5 pt. This is pre-existing and left unchanged.
- Docs (ticket 09): ADR-0023's tint wording (cards no longer take the dish tint on native) and the glossary's Glance Bar wording.
- Review (Neon: Standards low, Spec medium, then Spec medium on the fix range), range ec4058638..35a9290f8. Fixed (db18fca97..57ad77486, 70fe30c06..35a9290f8):
  - Show less no longer sticks once a text fits again; the step numeral and its tick swap over each other; an empty amount is no amount (`stepIngredientItems` in shared-react maps a step's linked lines for both apps).
  - One reference intake unit table (`REFERENCE_INTAKE_UNITS` in `@norish/shared`); `SectionCard` in its own file; spacing and leading tokens; comments cut to two lines.
  - Tests: the step line test draws the real icon stack; new tests for `ClampedText`, `IngredientIconStack`, the header's time bar, the cook mode peek and a worked-out Nutrition.
  - The card slice's hairline is its own view, so the band at a card's last join is gone everywhere (it was older code, visible in the Arrange sheet).
  - `Pill` and `PillButton` cap their own label at 2x and `Pill` grows past its height; timer chips, cookbook chips and the Cook label no longer clip at the largest text size. The step column's sizing numeral is hidden from accessibility.
- Kept: `min-h-[52px]` (used nine times across the app) and `tracking-[-0.4px]` (no token gives that size). Rejected: moving the text-size caps to one seam (the shared components already cap their own text; the rest is a caller's own text). Not a code finding: ADR-0023 still rejects neutral cards, which is what the canvas picked; ticket 09 updates it.
- Fixed: recipe-controls failed once in Maestro setup (ECONNRESET at the `config.authProviders` fetch after "Opened registration"). The setup script blocked in `spawnSync` past the server's 5 s keep-alive, so fetch reused a socket the server had closed; b356fb4ed awaits the spawn instead.
- Open: at the largest text size the library's grid cards cut off their footer pills (fixed card height, outside this spec). The step numeral swap has a recording, no unit test. Asked: none.
- Maestro on the Release build of 3158c9fdf (flows at 5231ed322): recipe-controls, recipe-edit, cook-mode, recipe-scale, recipe-range and recipe-arrange (3 runs in a row) all passed on the first run.
