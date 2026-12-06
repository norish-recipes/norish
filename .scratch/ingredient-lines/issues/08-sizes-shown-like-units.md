# 08: Sizes are shown like units

**What to build:** a size at the front of a name is drawn in the unit colour, in every language. Mike, 2026-12-06: "I still think size indicators should be green". Display only: ticket 07 stands, a size is never stored or parsed as a unit.

**Blocked by:** 07

**Status:** done

- [x] **One rule, in shared code:** a line with an amount and no unit, whose name's first word is a size word of the Ingredient Words (`sizes`, every language read together, folded the way those words are folded elsewhere), has that word as its size. "2 large eggs", "2 große Eier", "2 Large eggs". Not "large eggs" (no amount), not "1 cup large shrimp" (a unit), not a heading.
- [x] **Both apps** draw that word exactly as they draw a unit, wherever a recipe line's unit is drawn in the unit colour (recipe page, cook mode, and any other place found). The rest of the name is unchanged. Where a place shows no unit colour today, nothing changes.
- [x] **Nothing stored moves:** no change to the parse, the editors' text, the upgrade, scaling, conversion, groceries' stored fields or nutrition.
- [x] **An administrator's Ingredient Words** decide: an edited set colours its own sizes.
- [x] **Tests:** the rule over every shipped size word in every language, and its "not" cases; a component test in each app; a web E2E assertion that "2 large eggs" and "2 große Eier" both show the size in the unit style.
- [x] **Docs** (Terra): the 0.28 release note and the recipe guide say a size is shown like a unit but stays in the name.

## Comments

- **Rule.** `sizeOfLine` in `spelling-keys.ts`, read with `rules.sizes`; apps get the rules from `useLoadedSpellingRules` (null until the Ingredient Words query has data, so a name is plain until then).
- **Coloured.** Web `ReadonlyIngredientsList` (recipe page, cook mode); mobile `Line` (recipe page and cook mode). Left alone: step ingredient chips and the print card (no unit colour today), groceries (stored fields, not recipe lines).
- **Match.** Only a name whose first whitespace-delimited token is a size word alone matches, so "large,", "large-ish" and "large/medium eggs" stay plain; `rest` is the name after that whitespace, and neither app adds a space when it is empty.
- **Public share.** `shareLinks.publicConfig` also returns `sizes` (the administrator's size words, folded, from `spellingRules`); the share page passes them to `ReadonlyIngredientsList` as `sizeRules`. Mobile's share view draws `IngredientsSection`, which reads the session's words like its units, so it needs nothing more.
- **First frame.** The recipe layout seeds `config.ingredientWords`, so server HTML and first client render both show the size in colour. The un-seeded version had no mismatch risk: the persisted cache restores in `useOfflineController`'s effect after hydration, so the first client render never held it. Seeding adds about 21 KB to the recipe page HTML (223,452 to 244,606 bytes; the words are 5 KB gzipped). `useLoadedSpellingRules` stays for mobile and a failed seed, and subscribes once.
- **Left as is.** Markdown around a size ("**large** eggs", "[large eggs](url)") stays plain: plain is the safe fallback and the renderer owns markup.
- **Left as is.** "GROSS" and "MITTELGROSS" in capitals do not match "groß": the fold is shared with food matching and is not changed for a colour.
- **Arabic.** The size span comes first in the line, as a unit does, so it sits first in reading order.
- Gatekeeper, 2026-12-06: commits cd8723f79..2d6c44ee3, docs in d76155a39 (Terra). Review by Terra: five findings. Fixed: the split added a space before punctuation (a size now matches only as the first whole token); public shares showed sizes plain (`shareLinks.publicConfig` carries the size words); the E2E could pass with the size stored as a unit. Also fixed: the words are seeded on the recipe page, so the colour is in the first frame (about 21 KB more HTML, 5 KB compressed). Rejected: markdown around a size and German capitals stay plain. Verified on 2cd51ba38: six gates, docs gates, E2E 347 + 10 on the base path, no flakes.
