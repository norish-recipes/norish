# 09: Speaking to the groceries

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view in Add groceries on both apps, with a "to add" list of Groceries.

**Blocked by:** 07, 08

**Status:** ready-for-agent

- [ ] A mic beside the field opens the same view, not a copy of it.
- [ ] Rows hold a name and an amount, can be corrected and removed, and are added together as typed Groceries are, offline included on the iPhone.
- [ ] No dates and no repeats. Each row has its own Store, filled in from where that grocery went before and changed by tapping it; without one it says Store. The list stays when the speaking view closes.
- [ ] The iPhone's microphone permission text covers groceries too.
- [ ] New strings in every locale. **Tests:** the shared list; E2E and Maestro.
