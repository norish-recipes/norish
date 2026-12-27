# 05: Groceries follow their Planned Meal

**What to build:** the share record and the server rule that keeps groceries in step with servings and deletes.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] The share record of the spec, in a table of its own, written in the transaction that creates or merges the lines. Creating groceries takes the Planned Meal they are for, checked to be this household's; one that is gone adds the lines without following.
- [ ] One function works out the change, and the table in the spec is its test. The new line for an extra keeps the recipe line, the food and its Ingredient, and gets its Store as any added grocery does.
- [ ] Changing servings and deleting a meal apply it in the same transaction, under the list lock. A calendar write that is stale changes no grocery.
- [ ] Every way a line leaves the list is covered: deleted, cleared, cleaned up when old, and through the REST API. Open ones stay off, ticked ones count as bought.
- [ ] Renaming a line or changing its unit ends its share. Editing the amount, ticking, unticking, reordering and changing its Store don't.
- [ ] A line without an amount doesn't change with servings, and goes when its only meal is deleted.
- [ ] Merging households keeps shares working, as the meals and groceries move whole.
- [ ] Every device sees the change: the member who made it from the answer or a reread, the others from the grocery events.
- [ ] The panel after planning, "Add at once" and Groceries on a Planned Meal pass the meal, offline too, where the meal is created first.
- [ ] **Tests:** the database and API cases of the spec, two servings changes at once, and a servings change racing a tick.
