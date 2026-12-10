# 03: Recipes library unfolded

**What to build:** boards "Recipes · grid" and "Recipes · list".

**Blocked by:** 02

**Status:** done

- [x] Unfolded, the grid has 4 columns and the list 2 (`card-list.tsx`).
- [x] "Your library", the All / Recipes / Cookbooks switch and the grid/list toggle share one row (`library-header.tsx`).
- [x] Today's row shows more cards. The cards stay the app's size.
- [x] Closed is today's page, clear of the side bar.
- [ ] **Tests:** a Maestro flow on the Duo, closed and unfolded.

## Comments

- 03 (d01aacf00, c51621f4c): unfolded, cards run to the side bar (board's 847 pt), the end fade is the board's 120, the lenses keep one place under any heading word, and Today opens at its first slot. Closed and upright are unchanged. Card, toggle and row sizes are the app's.
- Found and fixed: on the Duo `useTabScroll` read a 54 pt bar (it ends at 82, no top inset), so a lens switch rested the list 28 pt under the title. This also moves Groceries' and Calendar's title fade.
- Box 5 open: `maestro/duo-recipes.yaml` passes closed (3 of 3); unfolded landscape was an agent-device walk with screenshots, as Maestro's taps miss there. The normal-iPhone flows run in the final pass.
- Seen, not changed: upright (669 x 951) draws no "Recipes" title at rest; that path is untouched here.
- Review round 1: fixed 1-7 (d90536b84, a8a4f2cb3, 2a933033e, cb68793b4, c88f5e701, c35248e51) and 10 (ff746f6bc: upright's 82 pt inset already holds the bar, which also hid the Groceries switch).
  Not fixed: 8 did not hold (shared pages already clear the side bar) and 9 did not hold (Groceries, Pantry and Calendar rest right, closed and unfolded). `duo-recipes` passes closed.
- Gatekeeper: done with the Tests box open on purpose (Maestro closed only; unfolded walked with agent-device; normal-iPhone flows in the final pass). Rejected: the side commits and the 120 pt fade as scope creep (asked for, a real Duo bug, and the board). Findings 8 and 9 did not hold on the device. Exit gates taken from the fix round (all six 0).
