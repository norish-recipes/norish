# 09: Your usuals

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** foods the household often writes down, offered before anything is typed.

**Blocked by:** 00

**Status:** ready-for-agent

- [ ] Add with an empty field shows up to 20, on both apps: a scrolling row of chips (Ingredient Icon and name) under the field that keeps the panel's height (on web it takes the repeat button's place while the field is empty), ending in a button that opens all of them as a list in the panel, at the same height. A usual tapped in the list shows "In groceries" there. They come from the names Completions already read (`groceries.names`: how often, and when last).
- [ ] Often and recent wins, by one plain rule in `packages/shared`. A name written once is no usual. A food with an open line on the list, under any spelling Completions fold together, isn't offered.
- [ ] One tap adds it as typing its name would, Store included, and the next usual takes its place. No amount is guessed.
- [ ] Typing replaces them with Completions. A household without history sees Add as it is today.
- [ ] Works offline from the cached names.
- [ ] New strings in every locale. **Tests:** the rule; E2E and Maestro for a tap.
