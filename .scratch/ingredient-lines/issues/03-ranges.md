# 03: Keep ranges

**What to build:** a line keeps its upper amount. See the spec, "Ranges are kept" and "Implementation Decisions".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] **Parse:**
  - The module fills `amountMax` from `quantity2`.
  - Each language's range words ("to", "bis", "tot", "à" and the others) live in `ingredient-words.default.json` beside "approximately", translated for every language. They become "-" only between two numbers.
  - `LEADING_QUANTITY` accepts en and em dashes.
- [ ] **Store:** a nullable `amount_max numeric(10,3)` on `recipe_ingredients` (Drizzle migration), carried through:
  - the repositories (`recipes.ts`, `ingredients.ts`);
  - the DTOs, zod contracts and tRPC, with the published OpenAPI snapshot updated (`pnpm --filter @norish/trpc test published-spec -u`);
  - the optimistic cache (`optimisticIngredients`);
  - share links;
  - the Norish archive writer, reader and shared copies;
  - search match snippets.
- [ ] **Show:** "1–2 EL Olivenöl" on web, iPhone, print and in cooking mode. Units take the plural of the upper amount.
- [ ] **Scale and convert:** both ends scale. Conversion picks one unit from the upper amount and expresses both ends in it. AI unit conversion carries `amountMax` in and out.
- [ ] **Edit:** the editor shows the range in the row text and saves both ends.
- [ ] **Groceries:** Add to Groceries shows and adds the upper amount (`useServingsScaler`, `useRecipeFoodsToBuy`) on web and iPhone.
- [ ] **One number:** nutrition, cost and a step's share read `amount`, as today.
- [ ] **Tests:**
  - unit tests for scaling, conversion across a threshold ("400–500 g") and plurals;
  - golden lines with ranges in several languages;
  - web E2E: a range is imported, shown, scaled, converted and added to groceries as the upper amount;
  - the iPhone flow is run on the simulator.

## Comments
