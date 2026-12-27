# 11: Undo after clearing groceries

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** a message with Undo after Delete done, Clear all and clearing the list, on both apps.

**Blocked by:** 00, 01, 05

**Status:** ready-for-agent

- [ ] Undo brings the lines back under the same ids, with their Store, amounts, Purchase Amount, tick, recipe line, repeat and order. Because the ids are the same, their meals' shares work again.
- [ ] It also takes back the Archived Groceries that clearing made, so a name isn't counted twice in Completions and usuals.
- [ ] Only lines of the member's own household come back. A Store, recipe line or repeat that has gone since is left empty instead of failing the undo.
- [ ] Undo offline follows the queued clear in the Outbox, in order. Undo twice restores once.
- [ ] Other devices see the lines return through the existing events. Deleting a single line offers no Undo.
- [ ] Clearing asks for no confirmation any more: the Undo replaces it. `shopping.md` no longer says clearing can't be undone.
- [ ] New strings in every locale. **Tests:** API, offline replay, and E2E and Maestro for clear and undo.
