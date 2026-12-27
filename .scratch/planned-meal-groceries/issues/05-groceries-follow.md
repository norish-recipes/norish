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

- An add names its meal as `plannedMeal: { id, servings }`: the servings the amounts are for, since the panel's stepper can differ from the meal's. The REST API takes no meal.
- A line is changed by the difference, so a hand edit stays; one cut below the difference is left as it is. A line that also holds an add for no meal keeps that part when the meal is deleted.
- An extra deleted while open stays off in proportion. A meal turned into a note keeps its groceries until the note is deleted.
- For ticket 11: undoing a clear must set `off` back to false on the restored lines' shares (by `grocery_id`; a renamed line's have none and stay ended).
- Lines for a meal wait for the plan writes before them, and are Queued behind the meal's creation. Servings changed between a tap on Add and the add landing reach the lines at the next change.
- The E2E spec and the Maestro flow are written, not run.
