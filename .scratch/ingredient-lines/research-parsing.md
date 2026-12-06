# Research: where ingredient text is parsed

2026-12-04, for #768. Read from the code at `547ec9d8e`; nothing was run except the spot checks noted. Corrected after Neon's second review the same day.

Every path calls one wrapper, `parseIngredientWithDefaults` (`packages/shared/src/lib/helpers.ts:116`, "PIWD" below), around `parse-ingredient`. Each caller then picks fields and post-processes in its own way. That's where the paths drift apart.

## Paths that turn text into a line

| Path | Where | Units map | Heading rule | Stored unit |
|---|---|---|---|---|
| JSON-LD / scraper import | `api/src/parser/parsers/ingredients.ts:81` | instance | `headingOrName` | `normalizeUnit(unitOfMeasure)` |
| AI extraction, metric | same as above via `normalizeRecipeFromJson` | instance | `headingOrName` | `normalizeUnit` |
| AI extraction, US | `api/src/parser/extraction-normalizer.ts:146` | instance | `headingOrName` | `unitOfMeasureID` (library id) |
| Paste / YAML import | `queue/src/paste-import/parser.ts:203` | instance | none | `normalizeUnit` |
| Text archives (Mela, Paprika, Recipe Keeper; Norish archives are structured JSON) | `shared-server/src/archive/parser-helpers.ts:216` | instance | `headingOf` (trailing `:`) | `unitOfMeasureID` |
| Mealie, unstructured rows | `shared-server/src/archive/mealie-parser.ts:443` | instance | none | `unitOfMeasureID` |
| Mealie / Tandoor, structured rows | `mealie-parser.ts:390`, `tandoor-parser.ts:192` | n/a | n/a | the source's unit name, raw |
| Recipe editor | `shared-react/src/recipes/recipe-editor-rows.ts:78` | `useUnitsQuery()`, `{}` until loaded | none | raw `unitOfMeasure` |
| Groceries, typed | `trpc/src/routers/groceries/groceries.ts:89`, `recurring.ts:339`, client `use-groceries-mutations.ts:347`, `use-parsed-grocery-name.ts`, web `grocery-purchase-amount.tsx` | instance / query | none | raw `unitOfMeasure` |
| Groceries, edited in Add to Groceries | `shared/src/lib/grocery-lines.ts:48` (`parseEditedIngredientLine`, a hand-rolled whitespace split) | none | none | raw word |
| Mobile Maestro seed | `apps/mobile/scripts/maestro-seed.mjs:213` | | none | raw `unitOfMeasure` |

Recipe writes run `normalizeUnit`: updates at `db/src/repositories/recipes.ts:1678`, creates at `ingredients.ts:251` (which stores `""` instead of `null` for no unit). This hides some of the drift for units the map knows. Grocery and recurring-grocery writes never normalize. The editor's line state holds translated labels (`recipe-editor.ts:153`), not ids.

Smaller differences:
- `quantity2` (ranges) is dropped on every path.
- `decode()` runs only on JSON-LD and AI US lines.
- The editor turns amount 0 into null.
- List markers are stripped twice on the archive path.
- `getUnitsForNormalization` (`db/src/repositories/ingredients.ts:39`) duplicates `getUnits`.

## Word-to-unit lookups

1. `normalizeUnit` (`unit-localization.ts:167`): the instance map with `foldUnitWord`; returns the id, or the input unchanged.
2. `resolveUnit` (`units.ts:284`): a fixed table with family and magnitude. It deliberately ignores the admin's map (ADR-0029).
3. The library's own matching inside PIWD, fed `flattenForLibrary` (the first short and plural per locale, plus alternates).
4. `normalizeUnitForGrouping` (`grocery-grouping.ts:29`): parses `` `1 ${unit} item` `` to get an id, otherwise lowercases.
5. A local `normalizeUnit` in `determine-recipe-system.ts:120`: lowercases and strips dots, then checks hard-coded `US_UNITS` / `METRIC_UNITS` / `NEUTRAL_UNITS` sets.
6. `leadingUnitOf` (`recipe-nutrition.ts:305`): `resolveUnit` on a name's first word, mass and volume only.
7. `PIECE_UNITS` (`recipe-nutrition.ts:~295`): a hard-coded set.

Regex readers for shop text (`pack-size.ts`, `store-page.ts`) sit on top of 2. They're a separate need, not recipe lines.

## Reading stored lines back

`lineFoodText` / `lineMeaning` (`ingredient-text.ts:78`) re-parse `amount + name` for a unitless line. `leadingUnitOf` reads a unit off the name. `detectFormSystem` (`recipe-editor.ts:369`) re-joins a stored line and parses it again. These exist because stored lines aren't always what today's parser would store, which is #768.

## Duplicated vs different

**Duplicated:**
- the "PIWD, then pick fields" block in five import paths;
- two heading rules;
- three unit-id lookups for recipe text (1, 4, 5);
- `getUnits` twice.

**Genuinely different:**
- `resolveUnit`'s fixed magnitude table (pricing, nutrition, conversion);
- Mealie and Tandoor's structured fields;
- the shop-text regexes;
- possibly groceries keeping the word as typed (undecided, see below).

## Candidate single entry points

- **Text → stored line:** one function in `@norish/shared` (PIWD + one heading rule + `normalizeUnit`, returning amount, unit id or raw word, name, heading). Every import path, the editor, and the #768 upgrade call it.
- **Word → unit id:** `normalizeUnit` alone. Grouping and system inference go through it, or through `resolveUnit` where they need a family.
- **Units map:** `getUnits` alone.

## Open for Mike

- Should groceries store the unit id (translated and grouped like recipe lines) or keep the word as typed?
- Should the editor's untouched-row rule stay? It's why old rows never heal when a recipe is edited.
