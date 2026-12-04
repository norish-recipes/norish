# 01: One parse for recipe lines

**What to build:** the shared module from the spec and every recipe path moved onto it. See the spec, "One parse", "Units are ids" and "Implementation Decisions".

**Blocked by:** none

**Status:** ready-for-agent

- [x] `@norish/shared/lib/ingredient-line.ts` exports `parseIngredientLines(lines, units)` and `parseIngredientLine(text, units)`.
  - Each returns `{ amount, amountMax, unit, name }` with headings as `"# Title"`, using the one heading rule (`headingOrName`).
  - `amountMax` stays null until ticket 03.
  - `parseIngredientWithDefaults` stays exported until ticket 02 moves the last caller.
- [x] Fluid ounce joins `units.default.json` in every language, so "2 fl. oz. bourbon" is 2 fluid ounces, not 2 bottles.
- [x] These call the module:
  - JSON-LD and scraper import (`parseIngredients`);
  - both halves of AI extraction;
  - paste import;
  - Mela, Paprika and Recipe Keeper (`buildRecipeDTO`);
  - Mealie's unstructured rows;
  - the recipe editor (`parseIngredientRow`);
  - `lineFoodText`.
- [x] The editor holds unit ids in its line state (`editorIngredientsOf`). It translates them only in the row text and the step chips (`seedIngredientRows`, `stepChipLabel`, `step-ingredient-chips.tsx`), and `detectFormSystem` reads ids without re-parsing. A typed "For the sauce:" saves as a heading.
- [x] Mealie and Tandoor structured units go through `normalizeUnit` before `inferSystemUsedFromParsed`; Tandoor loads the units map.
- [x] `determine-recipe-system.ts` votes by unit id, with every word it recognises today still voting through its id.
- [x] `headingOf` is kept for archive steps only.
- [x] `getUnitsForNormalization` is gone.
- [x] `attachIngredientsToRecipeByInputTx` stores `null` for no unit.
- [x] A golden-lines fixture table in several languages drives the module's test. It includes:
  - "kleine" and "n. B.";
  - "Type 405" and "2% milk";
  - numbered headings and list markers;
  - "fl. oz." and "m.-große" as it parses today.
- [x] Each path's tests show it stores what the module returns; existing tests pass.

## Comments

- 2026-12-04 (implementer): `inferSystemUsed(lines)` votes by `{ unit }`; a word the map lacks votes through the parser's own id (`libraryUnitId`, so "qt" stays US). One `getUnits` now lives in `db/repositories/units.ts`; the server-config loader re-exports it. `parseIngredientLines` returns headings with amount and unit null.
- Intended changes in what paths store: archive text imports, the AI US half and Mealie unstructured rows store a units-map id or the word as written instead of the parser library's id (a map-less "pint"/"meter" is now "pt"/"m."); "2 fl. oz." is `fluid_ounce`, not bottle (an admin-overridden units map gets it only by adding it); creates store `null`, not `""`, for no unit; paste, Mealie and the editor now apply the heading rule ("For the sauce:" → "# For the sauce"), and archives move from `headingOf` to it ("For the topping" becomes a heading, "Sauce, optional:" stays a name, "#Foo" becomes "# Foo").
- The editor's typed rows now save unit ids (they saved the typed word, which the server normalised to the same id); step chips pick the unit's plural by the chip's amount.
- Doc item for ticket 06: release notes on fluid ounce and on headings in paste/editor/archive imports.

- 2026-12-04 (review, Standards on Neon low, Spec on Neon high and Opus high): fixed — map ids kept from the parser (`lbs` → `pound`), amounted `#` lines, `""` units in editor state and on update, one normalize-or-null function, one line-to-DTO function, the system vote with a map that lacks a word, rows typed before the units map loads, `as any` and stale `locale` options in tests, comments, golden-lines tests for the editor and the AI metric half. Rejected — `amountMax` unused (ticket 03 fills it); `parseIngredientWithDefaults` tests not moved (ticket 02 moves them); step chips' plural by the chip's amount (translating an id needs an amount); more `lineFoodText` cases (ticket 04 replaces it). Routed to ticket 06 — `CONTEXT.md`'s Heading entry says a colon or a mark makes a heading, while the one rule also reads "For the topping".
- 2026-12-04 (re-review on Neon high): the units-arrival mechanism redesigned — the shared hook takes the editor's rows, one delayed parse reads the rows and units current when it fires, and the map's arrival (it has data, not `isLoading` off) parses the current typed rows again, on web and mobile; the unit lookup asks the units map before the parser's id. The two orders gave no different unit for any of 3,115 library and default-map spellings, so the reviewer's order was taken, with a test of an admin map that gives `c` to clove.
- 2026-12-04 (third round): the web editor's 300 ms delayed parse is removed, web emits on every change like mobile, a keystroke parses only its own row, and typed rows follow a changed units map.
