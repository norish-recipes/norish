# 01: One parse for recipe lines

**What to build:** the shared module from the spec and every recipe path moved onto it. See the spec, "One parse", "Units are ids" and "Implementation Decisions".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `@norish/shared/lib/ingredient-line.ts` exports `parseIngredientLines(lines, units)` and `parseIngredientLine(text, units)`.
  - Each returns `{ amount, amountMax, unit, name }` with headings as `"# Title"`, using the one heading rule (`headingOrName`).
  - `amountMax` stays null until ticket 03.
  - `parseIngredientWithDefaults` stays exported until ticket 02 moves the last caller.
- [ ] Fluid ounce joins `units.default.json` in every language, so "2 fl. oz. bourbon" is 2 fluid ounces, not 2 bottles.
- [ ] These call the module:
  - JSON-LD and scraper import (`parseIngredients`);
  - both halves of AI extraction;
  - paste import;
  - Mela, Paprika and Recipe Keeper (`buildRecipeDTO`);
  - Mealie's unstructured rows;
  - the recipe editor (`parseIngredientRow`);
  - `lineFoodText`.
- [ ] The editor holds unit ids in its line state (`editorIngredientsOf`). It translates them only in the row text and the step chips (`seedIngredientRows`, `stepChipLabel`, `step-ingredient-chips.tsx`), and `detectFormSystem` reads ids without re-parsing. A typed "For the sauce:" saves as a heading.
- [ ] Mealie and Tandoor structured units go through `normalizeUnit` before `inferSystemUsedFromParsed`; Tandoor loads the units map.
- [ ] `determine-recipe-system.ts` votes by unit id, with every word it recognises today still voting through its id.
- [ ] `headingOf` is kept for archive steps only.
- [ ] `getUnitsForNormalization` is gone.
- [ ] `attachIngredientsToRecipeByInputTx` stores `null` for no unit.
- [ ] A golden-lines fixture table in several languages drives the module's test. It includes:
  - "kleine" and "n. B.";
  - "Type 405" and "2% milk";
  - numbered headings and list markers;
  - "fl. oz." and "m.-große" as it parses today.
- [ ] Each path's tests show it stores what the module returns; existing tests pass.

## Comments
