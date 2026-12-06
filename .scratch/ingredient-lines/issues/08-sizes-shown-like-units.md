# 08: Sizes are shown like units

**What to build:** a size at the front of a name is drawn in the unit colour, in every language. Mike, 2026-12-06: "I still think size indicators should be green". Display only: ticket 07 stands, a size is never stored or parsed as a unit.

**Blocked by:** 07

**Status:** ready-for-agent

- [x] **One rule, in shared code:** a line with an amount and no unit, whose name's first word is a size word of the Ingredient Words (`sizes`, every language read together, folded the way those words are folded elsewhere), has that word as its size. "2 large eggs", "2 große Eier", "2 Large eggs". Not "large eggs" (no amount), not "1 cup large shrimp" (a unit), not a heading.
- [x] **Both apps** draw that word exactly as they draw a unit, wherever a recipe line's unit is drawn in the unit colour (recipe page, cook mode, and any other place found). The rest of the name is unchanged. Where a place shows no unit colour today, nothing changes.
- [x] **Nothing stored moves:** no change to the parse, the editors' text, the upgrade, scaling, conversion, groceries' stored fields or nutrition.
- [x] **An administrator's Ingredient Words** decide: an edited set colours its own sizes.
- [x] **Tests:** the rule over every shipped size word in every language, and its "not" cases; a component test in each app; a web E2E assertion that "2 large eggs" and "2 große Eier" both show the size in the unit style.
- [ ] **Docs** (Terra): the 0.28 release note and the recipe guide say a size is shown like a unit but stays in the name.

## Comments

- **Rule.** `sizeOfLine` in `spelling-keys.ts`, read with `rules.sizes`; apps get the rules from `useLoadedSpellingRules` (null until the Ingredient Words query has data, so a name is plain until then).
- **Coloured.** Web `ReadonlyIngredientsList` (recipe page, cook mode); mobile `Line` (recipe page and cook mode). Left alone: step ingredient chips and the print card (no unit colour today), groceries (stored fields, not recipe lines).
- **Hydration.** The words query is not seeded on the server, so the server and the first client render both show the name plain; the size colours when the query arrives. No mismatch. The public share page reads no words (the query needs a session) and shows sizes plain.
- **Arabic.** The size span comes first in the line, as a unit does, so it sits first in reading order.
