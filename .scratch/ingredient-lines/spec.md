# Ingredient lines: one parse

Status: ready-for-agent

From [#768](https://github.com/norish-recipes/norish/issues/768), root cause found on 2026-12-04. Target Version: 0.28.0-beta. The tickets are in `issues/`; the map of today's parsing is in `research-parsing.md`.

## Problem Statement

German recipes show "EL" and "TL" in white in some recipes and in green in others. Green means the line has a stored unit. White means the unit word was saved as part of the name: amount 1, no unit, name "EL Austernsauce". Today's parser reads these lines correctly. The white ones were imported on v0.15 or earlier, with a case-sensitive parser and a Dutch-only units map. Servers first started on one of those releases kept that map until v0.22, so imports up to v0.21 stored old ids like `el`, which show untranslated. Nothing ever reads a stored line again, so these rows never heal.

Looking for the cause showed that ingredient text is parsed on more than ten paths. Each calls `parseIngredientWithDefaults`, or its own splitter, and then picks the fields itself:

- **Units are stored three ways.** Web and paste imports store the unit id, while archive imports and the US half of AI imports store the parser library's id. The editor and typed groceries store the word as written, or a translated label.
- **Headings follow two different rules,** and several paths have none.
- **Recipe text has three unit lookups** besides `resolveUnit`.
- **Ranges are dropped everywhere.** "1-2 EL Olivenöl" is stored as 1 tablespoon; the 2 is lost.
- **"2 fl. oz." reads as 2 bottles,** because "fl." is a spelling of bottle and the units map has no fluid ounce.

The same line can be stored differently depending on how it came in. Fixes made on one path miss the others.

## Solution

**One parse.** `@norish/shared/lib/ingredient-line.ts` turns text into stored lines.

- It has one entry for a list (`parseIngredientLines`, which keeps the list-wide rules such as list markers) and one for a single line (`parseIngredientLine`).
- Each line comes back as `{ amount, amountMax, unit, name }`.
  - `unit` is a unit id, or the word as written when the units map doesn't know it.
  - A heading comes back as `name: "# Title"` with no amount and no unit, as it is stored today.
- One heading rule applies everywhere, today's `headingOrName`. A typed "For the sauce:" becomes a heading in the editor too, as it does on import.
- Every path that turns ingredient text into a line calls it: every import, the editor, typed and edited groceries, the readers of stored lines, and the mobile Maestro seed. It's the only code that imports `parse-ingredient`.

**Units are ids everywhere they're stored or passed around,** and are translated only where they're shown.

- The editor holds unit ids too. It translates them in the row text and the step chips, not in its line state.
- Servers turn every unit a client or the API sends into an id (`normalizeUnit`), for recipes as they do today and now for groceries and recurring groceries too.
- Fluid ounce joins the units map, so "2 fl. oz." is 2 fluid ounces.

**Groceries store unit ids.**

- A typed or edited "2 EL Öl" stores `tablespoon`. It shows translated for each housemate, in the list and in the edit fields, and groups with "2 tbsp" from a recipe.
- A word the units map doesn't know stays as typed, and groups with the same word in any case ("Packs" with "packs").

**Ranges are kept.**

- **Stored and shown:** a line stores its upper amount next to its amount. "1-2 EL", "1–2 EL", "1 to 2 tbsp", "1 bis 2 EL" and "1 tot 2 el" all become 1–2 tablespoon, using each language's range words, kept in the ingredient words config the way "approximately" is. The line shows "1–2 EL Olivenöl" on web, iPhone, print and in cooking mode.
- **Scaled and converted:** both ends scale with servings. Converting picks one unit from the upper amount and expresses both ends in it, so "400–500 g" becomes "14–18 oz", not "14 oz–1 lb".
- **Plurals and groceries:** units take the plural of the upper amount ("1–2 cups"). Adding to groceries shows and adds the upper amount, so you buy enough.
- **Everything else** reads the lower amount, as it does today: nutrition, cost and a step's share.
- **Already lost:** ranges dropped by older releases can't be brought back.

**The editor keeps untouched rows as stored.** Re-parsing a row nobody edited would apply a full re-parse, which breaks numbered headings, "Type 405" and the like. The boot upgrade heals the old rows once instead.

**Old rows are fixed once, at boot, and the readers that worked around them go.**

`lineFoodText` and `leadingUnitOf` read a unit out of the name of a line that has an amount and no unit, for food resolution and nutrition. After this, no stored line needs that. Reading old lines lives in one function, `fromOlderRelease` in `ingredient-line.ts`, beside the parse. It is called only where old data comes in: the boot upgrade, and the import of a Norish archive exported by an older release. Both readers are deleted, and `lineFoodText` becomes the line's name.

`fromOlderRelease` reads a stored line the way the readers read it today, so nothing changes about which food a line means:

- **Amount and no unit:**
  - **What it reads:** the shared parse of the amount and name. If that finds a unit id of the instance's map, the line gets that unit ("1 | – | EL Austernsauce" → 1 tablespoon "Austernsauce"). Otherwise, a first word that names a mass or volume in `resolveUnit`'s table is read as the unit, the way `leadingUnitOf` does.
  - **The name it stores:** the line's own words after the unit's words, so "EL Öl (0,5 l)" keeps "Öl (0,5 l)" and not the parse's "(0.5 l)". The parse's name is used only when the unit isn't at the front.
  - **Left alone:** a unit the map doesn't know. `lineFoodText` reads "2 | – | m.-große Knoblauchzehe(n)" today as unit "m." and "-große Knoblauchzehe(n)"; that line stays as it is.
  - **What it keeps:** the stored amount. A range the parse finds there ("1 | – | -2 EL Öl") gets its upper amount back.
- **No amount, no unit:** only a unit that needs no amount ("n. B. Salz" → to taste, "Salz"). "tbsp Olivenöl" stays as it is, as a new import stores it today.
- **Not touched:** headings and names with a line break.
- **Old unit ids:** an old id is mapped to today's (`el` → `tablespoon`), on recipe, grocery and recurring-grocery lines.
- **Foods:** rewritten lines are resolved again, asking no AI.
- **No copy:** the old values aren't kept. The Upgrade notes tell administrators to back up first.

Mike chose to rewrite on 2026-12-04, as an exception to "an upgrade never rewrites recipe lines". The words a line shows don't change, only which column holds them.

**Keeping it in one place.**

- **Lint:** a namespaced copy of ESLint's `no-restricted-imports` at error level forbids `parse-ingredient` everywhere except `ingredient-line.ts`. It has to be namespaced, the way `tooling/eslint/features.ts` does it, because a later core `no-restricted-imports` entry (`restrictEnvAccess` in `apps/web`) replaces earlier ones. `parseIngredientWithDefaults` moves inside the module and isn't exported.
- **Golden lines:** one fixture table holds lines in several languages and the stored lines they give. Any change to parsing shows up there, and every path gives what the table says because every path calls the module. It covers:
  - units and ranges;
  - headings;
  - "n. B.", "Type 405", "2% milk" and "kleine";
  - "fl. oz." and "m.-große".
- **AGENTS.md:** one line says text becomes an ingredient line only through that module.
- **Old data:** what an old parser stored is fixed by a boot upgrade that calls the same module, as this one does.

## User Stories

1. As a household member with recipes imported on an old release, I want "EL" and "TL" to show as units, so that the same recipe looks like the ones I imported last week.
2. As a household member, I want a line to be stored the same way whether I imported it, pasted it, typed it or restored it from an archive.
3. As a household member, I want "1–2 EL" kept as a range, scaled and converted, so that the recipe says what its author wrote.
4. As a household member, I want a range to put the upper amount on the groceries, so that I buy enough.
5. As a household member, I want units on the grocery list and in its edit fields translated and grouped like recipe lines, whoever typed them.
6. As an administrator, I want the Upgrade notes to tell me to back up first, because the upgrade rewrites recipe lines and can't be undone.

## Implementation Decisions

- **Kept separate:**
  - `resolveUnit`'s fixed table (ADR-0029: magnitude for prices, nutrition and conversion);
  - Mealie and Tandoor's structured fields, whose units go through `normalizeUnit` before system inference (Tandoor loads the units map for it);
  - the shop-text regexes (`pack-size.ts`, `store-page.ts`);
  - `headingOf` in the archive parser, now used for steps only.
- **Removed:**
  - the local `normalizeUnit` and word sets in `determine-recipe-system.ts`, which now votes by unit id, with every word it recognises today still voting through its id;
  - the parse in `normalizeUnitForGrouping`;
  - the hand-rolled `parseEditedIngredientLine`;
  - `getUnitsForNormalization`.

  `attachIngredientsToRecipeByInputTx` stores `null`, not `""`, for no unit.
- **Ranges:**
  - A nullable `amount_max numeric(10,3)` on `recipe_ingredients`, carried through:
    - the DTOs, zod contracts and tRPC, plus the published OpenAPI snapshot;
    - the repositories;
    - the optimistic cache;
    - share links;
    - the Norish archive writer, reader and shared copies;
    - search match snippets;
    - cooking mode on web and iPhone;
    - AI unit conversion (`unit-converter.ts`, `conversion.schema.ts`).
  - `LEADING_QUANTITY` accepts en and em dashes. Range words become "-" only between two numbers.
- **The upgrade** lives in `packages/api/src/startup/upgrades/before-0-28-recipe-lines.ts`, behind `UPGRADES_VERSION` 3, with `upgradeHouseholdNames` gated on `from < 2`.
  - **Order:** it runs after the seed corrections and the junk pile are seeded, and before the first-start catalogue cleanup, so the re-resolve sees today's catalogue.
  - **Batches:** it reads by cursor, 500 lines a batch, one transaction per batch.
  - **Recipe lines:** it writes `name` and `unit`, bumps `recipes.version` and leaves `updated_at` alone. After `resolveAgain(…, { refine: true })` it moves each rewritten line's nutrition share from its old `lineKey` to its new one.
  - **Grocery units** are mapped without a version bump. A stale offline edit replays through the server's `normalizeUnit`.
  - **Dry run:** `{ dryRun, onLine }` reports each text change and the foods the new text resolves to without minting (`knownLineFoods`). It writes nothing.
- **Queries** live in repositories and use the query builder, with no `execute(sql…)`.

## Testing Decisions

1. **Golden lines** in `packages/shared/__tests__/lib/` drive the module. One test per path shows it stores what the module returns. Existing tests that import `parseIngredientWithDefaults` move to the module.
2. **Ranges:**
   - unit tests for scaling, conversion across a unit threshold, and plurals;
   - web E2E: a range is imported, shown, scaled, converted and added to groceries as the upper amount;
   - the iPhone flow is run.
3. **Groceries:** a typed "2 EL Öl" stores `tablespoon`, shows "2 tbsp" to an English housemate in the list and the edit field, and groups with a recipe's tablespoon line; "Packs" groups with "packs".
4. **`fromOlderRelease` and the upgrade:**
   - rewritten:
     - "EL Austernsauce", "-2 EL Öl" (range back);
     - "GR CHERRYTOMATEN" by the parse;
     - a shop word only `resolveUnit` knows;
     - "n. B. Salz", `el`;
   - left alone:
     - numbered headings;
     - "Weizenmehl Type 405", "2% milk";
     - "m.-große Knoblauchzehe(n)";
     - "tbsp Olivenöl" with no amount;
   - "EL Öl (0,5 l)" keeps its comma;
     - line breaks;
   - every golden line that `lineFoodText` and `leadingUnitOf` read a unit id from today comes out of `fromOlderRelease` with that unit, and with a name that folds to the same food text;
   - an old Norish archive with "1 | – | EL Austernsauce" imports as 1 tablespoon "Austernsauce";
   - `recipes.version` goes up while `updated_at` stays;
   - a nutrition share follows its line after re-resolving;
   - a second run writes nothing;
   - households aren't renamed again.
5. **Lint:** importing `parse-ingredient` outside the module fails `pnpm lint`, in `apps/web` too.

## Out of Scope

- **Re-parsing untouched rows** in the editor.
- **Ranges and wrong units already stored by older releases.** "1 T butter" stored as teaspoon before 177f9af38 is an example; the original words were never stored.
- **"2 m.-große Knoblauchzehe(n)",** Chefkoch's "medium-sized", parses as a unit "m.". It's a parser bug for a ticket of its own. The golden lines record how it parses today, so its fix lands in one place.

## Further Notes

- Mike's calls on 2026-12-04:
  - rewrite old lines, with no saved copy and a backup warning;
  - centralise the parsing;
  - ranges must be kept.

  On "groceries store ids" and "the editor keeps untouched rows" he asked for the best option; these are my recommendations, flagged as such.
- My assumptions, flagged:
  - adding a range to groceries takes the upper amount;
  - converting a range picks its unit from the upper amount;
  - a typed "For the sauce:" becomes a heading in the editor.
- Mike on 2026-12-04: the read-time workarounds "ideally need to go", or at least be placed logically. So `fromOlderRelease` takes over what they read, with two exceptions:
  - a unit the map doesn't know ("m.") isn't stored;
  - the name keeps the line's own words.

  A line skipped for an unknown unit loses its read-time split. Its stored food stays, and only a later re-resolve reads the whole name. Ticket 05 counts these.
- This also reverses the 2026-10-04 read-only choice for "150 | – | GR CHERRYTOMATEN".
- Neon's two reviews on 2026-12-04 showed:
  - a full re-parse of stored lines breaks lines it should leave alone;
  - `parse-ingredient` reads range words only in English;
  - range conversion crosses unit thresholds;
  - `apps/web`'s lint config replaces a core `no-restricted-imports`.
