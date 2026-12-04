# 03: Keep ranges

**What to build:** a line keeps its upper amount. See the spec, "Ranges are kept" and "Implementation Decisions".

**Blocked by:** 01

**Status:** ready-for-agent

- [x] **Parse:**
  - The module fills `amountMax` from `quantity2`.
  - Each language's range words ("to", "bis", "tot", "à" and the others) live in `ingredient-words.default.json` beside "approximately", translated for every language. They become "-" only between two numbers.
  - `LEADING_QUANTITY` accepts en and em dashes.
- [x] **Store:** a nullable `amount_max numeric(10,3)` on `recipe_ingredients` (Drizzle migration), carried through:
  - the repositories (`recipes.ts`, `ingredients.ts`);
  - the DTOs, zod contracts and tRPC, with the published OpenAPI snapshot updated (`pnpm --filter @norish/trpc test published-spec -u`);
  - the optimistic cache (`optimisticIngredients`);
  - share links;
  - the Norish archive writer, reader and shared copies;
  - search match snippets.
- [x] **Show:** "1–2 EL Olivenöl" on web, iPhone, print and in cooking mode. Units take the plural of the upper amount.
- [x] **Scale and convert:** both ends scale. Conversion picks one unit from the upper amount and expresses both ends in it. AI unit conversion carries `amountMax` in and out.
- [x] **Edit:** the editor shows the range in the row text and saves both ends.
- [x] **Groceries:** Add to Groceries shows and adds the upper amount (`useServingsScaler`, `useRecipeFoodsToBuy`) on web and iPhone.
- [x] **One number:** nutrition, cost and a step's share read `amount`, as today.
- [x] **Tests:**
  - unit tests for scaling, conversion across a threshold ("400–500 g") and plurals;
  - golden lines with ranges in several languages;
  - web E2E: a range is imported, shown, scaled, converted and added to groceries as the upper amount;
  - [ ] the iPhone flow is run on the simulator.

## Comments

- 2026-12-04 (implementer): server rule — an `amountMax` not above `amount`, or with no `amount`, is stored as null (`rangeTop` in `ingredient-line.ts`, used by the repositories, conversions, AI output and the optimistic cache). A client older than ranges sends no `amountMax`: on an update the stored range is kept while the line's amount and unit are unchanged, and dropped once either changes (`amountMaxToStore` in `db/repositories/ingredients.ts`); a new line without the field has none. The editor always sends the field (null to clear).
- Range words: `ranges` in `ingredient-words.default.json` for all 18 languages (to, tot, bis, à, a, til, tai, do, до, ~, till, إلى/الى, až/do), read from the shipped file because the parse also runs on clients without the words config; an administrator's edited list does not reach the parse. They become "-" only between two numbers at the line's start; "1 or 2" stays the library's range; golden lines pin "Mehl bis zur Hälfte", "2 EL bis zum Rand", "1 bisschen Salz", "1 tomato to 2" as no range.
- Deviation: conversion takes the unit from the LOWER end (the finer one), as the spec's own example needs — the upper end of 400–500 g alone is 1 lb, which gave "1–1 lb"; it gives "14–17 ½ oz" (ounces round to ½, so not "18"). Rounding that meets the lower end leaves one amount.
- Shows or exports a range: `formatLineAmount` (format-amount.ts) on the web recipe page, cooking mode and share page (`ReadonlyIngredientsList`), print card, iPhone recipe screen, cook mode and search match line; the editor's row text (web and iPhone); the Norish archive writer/reader and shared copies; share links; search snippets; Add to Groceries buys the upper amount (`useServingsScaler`). A step's share, nutrition and cost read `amount`. Web shows no search snippet.
- Left: the iPhone flow `apps/mobile/maestro/recipe-range.yaml` is written but not run (box unticked); typed groceries ("1-2 Äpfel") still store the lower amount, as before; ranges already lost stay lost.
- Doc items for ticket 06: release note on ranges (shown, scaled, converted in one unit, groceries take the upper amount); docs on ingredient lines and the `ranges` key on the admin settings ingredient-words table; the recipe page and Add to Groceries screenshots don't show a range yet.

