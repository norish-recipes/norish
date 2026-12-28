# 05: Groceries follow their Planned Meal

**What to build:** the share record and the server rule that keeps groceries in step with servings and deletes.

**Blocked by:** 03

**Status:** ready-for-agent

- [x] The share record of the spec, in a table of its own, written in the transaction that creates or merges the lines. Creating groceries takes the Planned Meal they are for, checked to be this household's; one that is gone adds the lines without following.
- [x] One function works out the change, and the table in the spec is its test. The new line for an extra keeps the recipe line, the food and its Ingredient, and gets its Store as any added grocery does.
- [x] Changing servings and deleting a meal apply it in the same transaction, under the list lock. A calendar write that is stale changes no grocery.
- [x] Every way a line leaves the list is covered: deleted, cleared, cleaned up when old, and through the REST API. Open ones stay off, ticked ones count as bought.
- [x] Renaming a line or changing its unit ends its share. Editing the amount, ticking, unticking, reordering and changing its Store don't.
- [x] A line without an amount doesn't change with servings, and goes when its only meal is deleted.
- [x] Merging households keeps shares working, as the meals and groceries move whole.
- [x] Every device sees the change: the member who made it from the answer or a reread, the others from the grocery events.
- [x] The panel after planning, "Add at once" and Groceries on a Planned Meal pass the meal, offline too, where the meal is created first.
- [x] **Tests:** the database and API cases of the spec, two servings changes at once, and a servings change racing a tick.

## Comments

- An add names its meal as `plannedMeal: { id, servings, mealServings }`: the servings the amounts are for, since the panel's stepper can differ from the meal's, and the meal's own as the device knew them. The REST API takes no meal.
- A line is changed by the difference, so a hand edit stays; one the difference takes to 0 goes, unless it holds another part. A line that also holds an add for no meal keeps that part when the meal is deleted.
- Superseded 2026-12-28 by Mike's pick at the end of these Comments: ~~an amount a member declined counts as covered, like a bought one~~.
- A meal turned into a note, cleaned up as old, or gone with its recipe ends its shares: its groceries stay, also when another meal on the same line is deleted.
- For ticket 11: undoing a clear must set `off` back to false on the restored lines' shares (by `grocery_id`; a renamed line's have none and stay ended).
- Lines for a meal wait for the plan writes before them, and are Queued behind the meal's creation. An add that lands after the meal's servings changed is brought to them in its own transaction.
- The E2E spec and the Maestro flow are written, not run.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon high and Opus high, side by side; Opus reproduced five amounts by running the code).
- fix: share function rebuilt on the spec's model (a share's amount-at-servings is fixed; only what its line holds changes), covering a zero share orphaning a line, a declined extra, a ticked share's servings rewritten, a hand-cut line, a line whose amount was removed, the old-plan clean-up taking a sibling's part; an add landing after a servings change brought to the meal's servings in its transaction; a meal turned into a note ends its shares (groceries stay); extras resolve their Ingredient and Store as any add; the add waits for exactly the write scopes it needs; one type for the planned meal's groceries choice; one route-params helper; one food normalizer; lock order checked against a recipe edit.
- decided, for Mike to veto: a declined amount counts as covered, like a bought one; a food whose every share is off stays off entirely; a line the difference takes to 0 goes.
- reject: raising a meal after an add at a higher stepper value lowers the amount (the spec's share formula); a delete landing before a quick add leaves unfollowed lines (ticket: a gone meal adds without following); E2E and Maestro not run (final pass).
- Fix round 1 (ad3fa1c16..40f26d5c0, Opus): all 14 findings, gates green with tests uncached. Migration 0110 drops `held_servings`.
- Re-review 1 (Neon high, at 40f26d5c0). Brief for round 2: the session scratchpad's `t05-fix2.txt`.
  - fix: an off share beside a live one of the same food still scales (delete a line, add the meal again, 4 to 6 gives 1000 g, not 750 g; 4 to 2 removes the line); a declined extra still counts after its ticked line is unticked and servings go back (500 g cut to 250 g); a shared line cut by hand below the difference records a change it never got (4 to 2 to 4 turns 200 g into 450 g).
  - verify, then fix: shares ended by a recipe delete, a meal turned into a note and an account delete are written outside the list lock; the clean-up of old ticked lines doesn't settle shares as a clear does; a late add that removes a line doesn't tell the member who added; a meal deleted while its creation is still Queued.
  - reject: `mealServings` and bringing a late add to the meal's servings as unasked (decided in round 1); a note's deletion leaving its groceries (decided in round 1); an unshared line cut below the difference going, then a raise adding only its difference (round 1, case 4). The reviewer read the ticket as it was before the round 1 log was committed.
- Fix round 2 (5e0dcb829..84ba30e49, Opus). The rules now, for Mike to veto:
  - A deleted or renamed line's share drops out of the sum whole, so adding the meal again starts clean (500 g, 4 to 6 gives 750 g). A declined extra counts only for the servings it was added for: back at 4, an unticked 500 g stays 500 g.
  - A share records what its line was really changed by. A shared line cut by hand to 200 g that could not take a cut (4 to 2) takes it when it can: 2 to 3 gives 75 g, as 4 to 3 does, and 4 to 2 to 4 gives 200 g. This is the one case where a raise lowers a line.
  - Every write of shares takes the list lock, in the order list, household row, recipes by id. The clean-up of old ticked lines settles shares as a clear does.
  - reject after verifying: a late add that removes a line not telling the adder (the delete event reaches them, and the list rereads on a fresh subscription).
- Re-review 2 (Neon high, at 361e790b8). Third pass on the share function, third set of wrong amounts, so no fix round 3 on it: the rule changes, and which rule is Mike's.
  - ask (Mike): three more sequences give wrong amounts, all where one food has several lines for one meal (an extra after ticking, or the meal added twice) and one of them was deleted: two declined extras that overlap (8 to 6 raises a line, 6 to 8 lowers it); a declined extra beside a second add (back at 4, 500 g cut to 250 g); a second add drained to 0 (6 to 2 to 3 gives 250 g, 6 to 3 gives 375 g). Proposed: once a member deletes one of a food's lines for a meal, that food stops following that meal and its other lines stay as they are; adding the meal again starts fresh. The line above that says "counts as covered, like a bought one" is superseded either way.
  - verify, then fix (does not wait for the answer): an add takes recipes before the household row its insert locks, against the order list, household row, recipes; a household merge, an account delete that plans none of the member's recipes, and the catalogue and resolve-again jobs write groceries without the list lock.
  - reject: recurring grocery writes that take no lock themselves (every caller holds it); Escape closing a panel while a tooltip shows (a tooltip is not something the member opened, and this is how it was before).
  - nothing found: the clean-up of old lines against a manual clear.
- Fix round 3 (eff08adcd, 46d9b30b0, 7298ad355, Opus), the share rule untouched. The E2E spec had never passed: it ticked HeroUI's hidden checkbox input; it now passes 5 of 5. An add locks list, household row, recipes like every other writer. The list lock now shares the ingredient-tree lock, so a food move, a household join or move, an account delete and resolve-again never run beside a list being written; grocery writes wait while one of those commits, as Pantry writes do. The account-deletion test that expected an add to be refused now expects both to succeed.
- Re-review 3, locks only (Neon high, at 7298ad355): no writer left outside the locks; the replaced account-deletion test asserted Postgres picking a deadlock victim, not a guard, so nothing is lost.
  - reject, older than this ticket: three deadlocks between a recipe edit or the delete of an unplanned recipe and a clear, a tick, a rename that splits a line, or an alias removal. Each cycle is made of row locks and the `ON DELETE SET NULL` from recipe lines to groceries, none of them new here. For Mike as a follow-up of its own.
  - accepted, for Mike to veto: the list lock shares the instance-wide ingredient-tree lock, so every household's grocery write waits while the catalogue refresh (at start and nightly), the nightly sweep, a food move or a household move commits. Not measured.
  - Open: only the share rule above, which waits for Mike.
- Mike, 2026-12-28, on the proposed rule: "but what if you only partially add a recipe to begin with?" Answered from the code: an ingredient left out when adding gets no share at all (`meal-shares.ts:187` inserts only what was added), so it never follows, and what was added follows by the amount it was added at. The rule is about a line deleted afterwards. His pick is still open.
- **Mike, 2026-12-28: "Sounds fine continue".** The rule is: once a member deletes one of a food's open lines for a meal, that food stops following that meal. Its other lines for the meal stay as they are, and adding the meal again starts fresh. A ticked line that is deleted or cleared still counts as bought, as the spec says. The spec's "The record outlives its line" now says so. Fix round 4 rebuilds the share function on it; the three sequences of re-review 2 are its cases.
- Fix round 4 (b4303ce5d, 76e51169b, c6f39827b, Opus), the share function rebuilt on Mike's rule:
  - `ended_by` replaces `off` (migration 0111): the line whose open deletion ended the food for that meal. Ended shares are never read again and a new add makes new ones. The "declined" and "carried" arithmetic is gone.
  - The three sequences of re-review 2 give what the rule says. A generated test checks that servings there and back give the same food totals; a line that drops to 0 on the way is removed and its amount lands on another line.
  - A rename or a unit change is treated like a delete, ticked or not, and removes the shares (nothing undoes a rename).
  - The fixer's choices, for Mike to veto: a meal that needs nothing of a shared line keeps following when that line is deleted or renamed; clearing a ticked line whose amount was removed also ends its food.
  - Gates all exit 0 (tests uncached); `planned-meal-groceries.e2e.ts` 3 of 3 and `calendar-planning.e2e.ts` 5 of 5.
  - For ticket 11, replacing the note above: undoing a clear must set `ended_by` back to null on the shares where it is one of the restored lines' ids, then bring those meals to their current servings (`followMealTx`). Undo doesn't reset `mixed`, so a surviving line shared with another meal may keep a leftover amount.
- Review of round 4 (Standards Neon low; Spec Neon high with its own generated comparison, 4,000+ runs, at c6f39827b). The deletion rule holds: the spec's table, ticked lines never changing, a deleted open line ending its food for that meal only, a new add starting fresh, and the three old sequences all pass. What it found is in hand edits and lines the function removes itself:
  - fix: a hand-raised extra is deleted when its share reaches 0 (500 g ticked, 4 to 6 gives 250 g, raised by hand to 350 g, 6 to 4 should leave 100 g and 4 to 6 give 350 g again; got 0 g, then 250 g).
  - fix: a ticked line whose amount was removed blocks a new open line (500 g ticked, 4 to 8 gives 500 g open, the ticked line's amount removed; 8 to 4 to 6 should give 250 g open as 8 to 6 does; got 0 g).
  - fix: a hand-cut line the function removed is read as bought (500 g cut by hand to 100 g; 4 to 1 to 2 should give 0 g as 4 to 2 does, and 4 to 1 to 8 should give 600 g as 4 to 8 does; got 125 g and 875 g).
  - fix, the fixer's second choice contradicts Mike's rule: a ticked line that is cleared counts as bought whatever its amount (500 g ticked, 4 to 6 gives 250 g open, the ticked line's amount removed, 6 to 8 gives 500 g, clear; 8 to 10 should give 750 g and deleting the meal should remove it; got a frozen 500 g that outlives the meal).
  - fix, the fixer's first choice: a share on the deleted or renamed open line ends its food for its meal whatever it holds at that moment (meal A: 500 g ticked and a second add of 500 g on a line shared with meal B's 250 g; 4 to 2 takes A's part off; delete the line; 2 to 4 should add nothing; got 500 g). Decided by the gatekeeper for the zero-amount extra too, for Mike to veto: one rule, and missing is better than wrong.
  - verify, then fix: the background split of a food (`ingredient-relocation.ts`, `writeGroceryParts`) renames a line without telling its shares. It is not a member's act, so the share should go on following under the new name.
  - fix (Standards): a local still named `off` in `meal-shares.ts`; a key built by joining two strings with a space.
  - reject: which line holds an amount can differ by route in 5.8% of generated runs, all where one meal's food sat on two open lines in different Stores and a lowering removed one (500 g at Store A and 500 g at Store B, 4 to 2 to 4 gives 1000 g at A). The removed line is gone with its Store, and the amount coming back joins the meal's remaining line, as any add merges. Totals are the same by every route. For Mike to veto.
  - moved to ticket 11: what an undo of a clear has to restore.
