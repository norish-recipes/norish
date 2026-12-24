# 09: Speaking to the groceries

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view in Add groceries on both apps, with a "to add" list of Groceries.

**Blocked by:** 07, 08

**Status:** ready-for-agent

- [x] A mic beside the field opens the same view, not a copy of it.
- [x] Rows hold a name and an amount, can be corrected and removed, and are added together as typed Groceries are, offline included on the iPhone.
- [x] No dates and no repeats. Each row has its own Store, filled in from where that grocery went before and changed by tapping it; without one it says Store. The list stays when the speaking view closes.
- [x] The iPhone's microphone permission text covers groceries too.
- [x] New strings in every locale. **Tests:** the shared list; E2E and Maestro.

## Comments

**Implementation (2026-12-24).**

- A row's Store is the one picked by hand, else the open line's of that name, else the one the household last sent that food to. The last comes from a new query, `stores.foodStores`, read as Add opens and kept in the Warm Set, so nothing heard leaves the device before Add. Without a match the row says "Store" and the server's own rule decides on Add, which is looser and may still find one. A household without Stores sees no Store buttons.
- A day said is dropped and its word stays grey. "Every week" makes no repeat; where no AI reads the phrase, those words can stay in the name.
- The list belongs to the Add panel (web) and screen (iPhone), above the views, so it stays when the listening view closes. While it has rows and the field is empty, the typed grocery's Store and Repeat are hidden.
- Deviations: the iPhone's Store picker is the sheet step Groceries already uses, where the canvas draws a menu, and opening it ends the talk. The on-device prompt now names household products too, as the server's does. The listening view's test ids on the iPhone still start with `pantry-`.
- Not proven: the microphone and the changed on-device prompt on a real iPhone, and VoiceOver.
