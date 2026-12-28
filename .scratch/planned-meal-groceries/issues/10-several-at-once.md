# 10: Several groceries at once

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** typed or pasted foods, by comma or line break, fill the "to add" list.

**Blocked by:** 00

**Status:** done

- [x] The Pantry's comma reading (`readTypedFoods`) decides what is a list, so "onions, diced" is one grocery where it is one in the Pantry. Line breaks always separate; blank lines, bullets and checkbox marks from a pasted list are dropped.
- [x] Pasting several lines into the one-line field keeps the line breaks, on web and iPhone.
- [x] Several foods go to the list speaking uses (`useGroceriesToAdd`), each with its amount, unit and Store. One food adds straight away, as now.
- [x] Typed amounts are read by `ingredient-line.ts`. A decimal comma ("1,5 l milk") separates nothing.
- [x] The Store, aisle and repeat fields act as they do beside spoken rows. Offline works, on the web too.
- [x] New strings in every locale. **Tests:** "milk, eggs, bin bags", a pasted list with bullets, "onions, diced", "1,5 l melk, 2 uien"; E2E and Maestro.

## Comments

- A comma piece that is only preparation words stays with the food before it ("onions, diced"): the server's junk pile isn't on the client. A food the Pantry knows stays whole.
- Enter or Add on several typed foods only fills the list; a second Add adds. A multi-line paste fills it at once. Form fields hide while the field holds several, and their Store and repeat don't go to the rows.
- No new strings. A food the list can't hold (over 100 characters) stays in the field.
- Unticked, paste on iPhone: the screen reads line breaks from the field's text, which assumes iOS keeps them in a one-line field. Not tried on a simulator; `groceries-several.yaml` (not run) types commas only.

**Review (gatekeeper), 2026-12-28.** Standards (Neon low), Spec (Neon medium), fadcd30b9 and 82c3d7888.
- fix: a paste on iPhone could not work (a one-line field turns line breaks into spaces): the add field is `multiline` at one line's height, Return still adds (d8f893748; React Native's source confirms both, a simulator has not). Numbered lists ("1. rice") kept their number as an amount; a number is a marker only when two or more lines count 1, 2, 3 in order, checkboxes taken off first (11e4bf3ca, 818827679). A trailing comma. Rows the list refused went back into the field, where Add then did nothing: the list takes any typed grocery, as typing it alone does (bd9628701); one with an amount the column can't hold is sent on its own, refused with the usual "not saved", and the rest are added (8fb41d502). The add field's state is shared by both apps (e79df3fec); the list reader left the Pantry's module (694a8ba67).
- reject: "tomatoes, cherry" as two rows (the ticket makes the Pantry's comma reading the rule); "salt, pepper and oil" as two rows (only commas and line breaks separate); French preparation words missing from the spelling rules (existing data); the Store and repeat fields hiding (spoken rows do the same).
- The unticked box (paste on iPhone) and one open point wait for the simulator pass: an entry longer than one line wraps and scrolls inside the 48 pt field, where it scrolled sideways before.
- Gates green on an independent run at d660fea81 and by the fixer at 8fb41d502; E2E for the spec with repeats. Not run: Maestro, a simulator.

### Simulator pass (2026-12-28, at 9bf1d0a8e)

- Seen: text and placeholder are centred, Return submits, and a real paste of several lines gives the rows to check with bullets and the blank line gone and nothing saved before Add. The paste box is ticked on that.
- Bug, to fix: a long single entry wraps, but its top line is cut by the field's edge.
- Maestro: `groceries-several.yaml` tapped an Add without an id; fixed in `f61c3c553`, then three passes in a row.
- Fixed (`343c2fe84`, `4dc8451e7`, `e9a1b9c09`): the add field grows with its text to four lines, then scrolls by whole lines with the caret in view; Store, Repeat and "Add multiple" stay visible and Return shrinks it back. The edit sheet and the row step keep the one-line field. Seen on the 18 Pro (`fix-3b-*.png`).
- Exit verify at `05107d4a1` (Haiku): cycles, format, lint, typecheck, tests (uncached) and build all exit 0.
