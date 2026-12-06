# 07: Sizes are not units

**What to build:** "2 large eggs" is amount 2, name "large eggs", as "2 große Eier" already is. Mike, 2026-12-06: "not green at all"; the upgrade moves stored size units back into the name.

**Blocked by:** 04

**Status:** done

Today the `parse-ingredient` library reads its own "large", "medium" and "small" (and "lg", "lg.", "md", "md.", "med", "med.", "sm", "sm.") as units. Only English has them, so English sizes are green and every other language's are part of the name.

- [x] **The parse:** the library's three size units are never a unit, in every entry of `ingredient-line.ts` (recipe lines, lists, groceries, edited rows). The word stays in the name as written. A units map that itself defines such a word as a unit keeps it: the map is the administrator's.
- [x] **Structured units:** every path that stores a unit word it was handed (`storedUnit`, the structured imports) puts a size word at the front of the name instead.
- [x] **`fromOlderRelease`:** a stored line whose unit is one of those words, and that the units map does not define, gets no unit and its name with the word in front, as stored ("Large" stays "Large"). Its amount and upper amount do not change. Every other stored line reads exactly as it does at 826b8d517.
- [x] **The 0.28 upgrade** does this to stored recipe lines, with what it already does for a changed line (food re-pointed, `recipes.version`, nutrition shares). Stored groceries follow whatever the upgrade does for groceries today. An instance that already ran the upgrade on an earlier 0.28 RC still gets this change.
- [x] **Nothing else moves:** the generated-lines snapshot and `older-release-lines.json` change only on lines with a size word, each looked at.
- [x] **Tests:** golden lines for the entries above; a generated rule "a size word is never a unit unless the map defines it"; the upgrade's own tests.
- [x] **Measure** on the real data again (ticket 05's method and privacy rules), as run 3: the only differences from run 2 are size lines.
- [x] **Docs** (Terra): the 0.28 release note's ingredient-lines entry and the recipe guide, one sentence each.

## Comments

- **Parse.** `parseLine` hands parse-ingredient `ignoreUOMs`: the library's size spellings that the units map spells no unit with (`sizesOutside`). Folding the map's spellings takes about 1 ms, so the list is kept per map and built only where a line holds a size's letters. Map units that start with a size ("large pinch", "small splash") still read as units. Knock-ons: "2 x large eggs" and "1 X Large egg" now drop the multiplier sign, since the sign-less reading no longer has a unit (intended). "eggs 2 large" reads as 2, "eggs large", the way "Eier 2 große" reads. "2 large" reads as 2, "large".
- **Consumers.**
  - Every text entry (`parseIngredientLine`, `parseIngredientLines`, `parseGroceryLine`, `parseEditedGroceryLine`, the name re-read in `fromOlderRelease`) goes through `parseTexts`/`parseLine`, so the change is made there.
  - `keptUnit` (edited grocery rows, `recipe-editor-rows.ts`, `grocery-lines.ts`) never keeps a size as the unit.
  - Structured units: every recipe write goes through `withResolvedIngredients` (tRPC create/update, Mealie, Tandoor, archive, AI and image imports). It moves a size unit with `withSizeInName`, the same function the upgrade uses, so a write and the upgrade cannot disagree. `storedUnit` itself is unchanged.
  - Groceries and recurring groceries that are sent a structured unit are not moved. The upgrade only maps their units by id, grocery text no longer yields a size, and a grocery copied from a recipe line inherits a line that has no size.
  - The nutrition piece rule for sizes stays, for map-defined sizes and an import's "groß"; only its comment changed. The AI plain-name prompt already strips sizes.
- **`fromOlderRelease`.** Its size branch is `withSizeInName`. It moves the size to the name, then reads the line again as one with no unit, so "1 | large | pinch salt" becomes generous_pinch "salt". Amount and upper amount are kept. A line is left alone under the old guards (non-numeric amount, heading, line break), and also where the moved name would flip `lineNamesNoFood`: an empty name, ")", "200g".
- **Upgrade re-run.** `UPGRADES_VERSION` goes from 3 to 4.
  - From version 2 or lower, the whole pass runs as before, size move included.
  - From version 3 (an earlier 0.28 RC ran the pass) it runs with `sizesOnly`. `listRecipeLinesAfter` reads only recipes with a line whose unit is one of `sizesOutside(units)`, matched case-insensitively with `ilike` in the query builder. The plan reads those lines with `withSizeInName` instead of `fromOlderRelease`, and groceries and recurring groceries are not read at all.
  - So a line the 0.28 parse stored is never put through `fromOlderRelease`. Its recipe's version, foods and nutrition shares are untouched. A sized recipe's other lines are read only for the share keys they hold.
  - The write, version bump, food re-read and share move are still the one implementation. `clean-up-catalogue` waits for 4 through the same constant.
  - A size line a structured import stored during the RC window, with a name we never parsed, gets the same `withSizeInName` the write path now applies. The re-read after the move only reads a map unit spelled with the size ("large pinch"); the generated rule pins that.
- **Found by Terra's review:** the first version re-ran the whole pass from 3. That rewrote lines today's parse stores: "1-2-3 cups milk" (1 | | "-3 cups milk") became a 1–3 cup range, and "EL 2 Öl" (2 | | "EL Öl") became tablespoon "Öl". Each rewrite also bumped `recipes.version`. My fixed-point check (0 of 2,105) covered only the shapes the generator happened to make.
- **Comparison against 826b8d517** (`git archive` copy, four units maps: default, one defining every size, one defining "large", empty).
  - `fromOlderRelease` over 89,402 shapes: every non-size shape is identical, including object identity (default 52,985, all 89,402, large 58,453, empty 52,985).
  - Default map, size shapes: 22,417 moved, of which 289 were then read as a map unit. 14,000 were left alone: 8,400 non-numeric amount, 1,600 heading, 800 line break, 3,200 name flip. 0 violations.
  - Text: 43,577 texts, each read as a line and as a grocery, plus 7,263 lists (half with a comma-decimal line) and 10,887 edited rows. Under the map that defines every size, nothing differs. Under the default map, 22,502 line readings, 22,503 grocery readings, 4,176 lists and 5,698 edited rows differ, and every one is a size line: the old reading had a size unit, or the multiplier sign was dropped before a size ("1 1/2 x large eggs" now reads "large eggs"). Two old readings changed beyond that. "2 large:" was the heading "# 2 large" and now reads 2, "large:", as "2 große:" does. The grocery "# 2 large eggs" lost its unit "large". The "large" and empty maps give the same picture (19,750 and 24,426 line readings differ). No text without a size word differs under any map.
- **Snapshot.** 100 lines added and 6 removed, each one read; every line holds a size word. The 6 removed lines are the multiplier knock-on ("2x Large egg" now reads "Large egg"). The rest are new `generateSizeTexts` lines and new stored shapes. `older-release-lines.json` has no size-unit entry, so it is unchanged.
- **Mutation check, re-run fix.** 7 mutations, all caught:
  - plan reads every line with `fromOlderRelease`;
  - no query filter (caught by the read count);
  - the pass never `sizesOnly`;
  - groceries read from 3;
  - the size move never re-read (caught by the shared tests and, on its own, by the db write test);
  - the selection takes older lines.
  - Tests added: "from an earlier 0.28 RC (version 3), moves only stored sizes and touches no other line" and "reads only the lines of recipes with a stored size" (api); the generated rules "the upgrade's re-run from a 0.28 RC selects no line today's parse stores" and "moves a size the same in the upgrade and a recipe write"; the write test's "large" + "pinch salt"; the gate test's `sizesOnly` argument.
- **Mutation check.** 10 mutations, all caught: no `ignoreUOMs`; `keptUnit` keeps sizes; no move in `fromOlderRelease`; no move in `withResolvedIngredients`; the gate back to version 2 only; no flip guard; map sizes ignored too; range dropped; the size check narrowed to "large"; headings moved.
- **Not done here.** Measure and Docs (other agents). No E2E or Maestro flow asserts a size as a unit, so none changed; neither E2E nor a simulator was run.
- Gatekeeper, 2026-12-06: commits dca54380b..dde449d9c, docs in 718671a2d (Terra). Reviews by Terra, since Neon could not run: one finding (the re-run from version 3 ran the whole old-line pass over lines the 0.28 parse stored), fixed by the sizes-only re-run; its re-check found nothing. Measure, run 3 (private, outside the repo): 1,493 lines in 326 recipes, 106 more than run 2 and every one a stored size; no other line differs, no amount changed. The re-run from version 3 rewrites the same 106 and ends equal to a direct upgrade; a recipe typed during the RC window is not read. No stored grocery has a size unit on that data.
- Logged, not fixed: the food matcher reads "very" in a later comma piece as a Polish plural of "vera", the Albanian spelling of wine, so two onion lines gain wine when their foods are read again. A save on 0.27 does the same. "2 EL" with no name is stored as 2, name "EL".
