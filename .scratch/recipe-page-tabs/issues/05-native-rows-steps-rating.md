# 05: iPhone ingredient rows, steps and rating as drawn

**What to build:** the native counterpart of ticket 03. Cook mode (`cook-ingredients.tsx`, `cook-step-body.tsx`) follows through the shared `Line` and step line.

**Blocked by:** 03, 04

**Status:** ready-for-agent

- [ ] `<amount> <unit> <name>` rows with aligned amount and unit columns (measured per recipe), the unit in the unit colour, and Unit Style respected. Notes come from the shared `nameAndNote`.
- [ ] Steps have the numeral and "of N" on their own line. A done step greys and strikes through without a tick. Steps are set apart by space alone.
- [ ] The step ingredient line fits as many whole names as the width allows, then "+N".
- [ ] Rating under the title: your own stars filled, with the average and count beside them, and tapping rates.
- [ ] Drawn details: Prep left and Cook right in the time bar, "1 portion" with labels under the segments in Nutrition, and a plain Manage pill.
- [ ] Large text sizes still hold (the numeral line, the columns).
- [ ] **Tests:** component tests for columns, a done step and fitted names. A Maestro flow rates from the header and marks a step done, run on the simulator, light and dark.

## Comments
