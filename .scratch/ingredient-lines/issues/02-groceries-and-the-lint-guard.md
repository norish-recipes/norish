# 02: Groceries on the one parse, and the lint guard

**What to build:** typed and edited groceries go through the shared module and store unit ids, and a lint rule keeps every future path on it. See the spec, "Groceries store unit ids" and "Keeping it in one place".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] These call the module and store its unit id:
  - server `groceries.ts` and `recurring.ts`;
  - client `use-groceries-mutations.ts` and `use-parsed-grocery-name.ts`;
  - web `grocery-purchase-amount.tsx`;
  - Add to Groceries' line edit, where `parseEditedIngredientLine` is replaced and keeps "what the text doesn't say stays the line's".
- [ ] The server turns every incoming grocery and recurring-grocery unit into an id with `normalizeUnit`: tRPC create, REST `POST /groceries`, `createRecurring`, `updateRecurring` and the offline replay.
- [ ] Edit fields show the translated unit: `edit-grocery-panel.tsx`, mobile `edit-grocery-screen.tsx`, `formatEditableIngredient`.
- [ ] Grouping compares unit ids; a unit the map doesn't know groups case-insensitively. `normalizeUnitForGrouping` no longer parses.
- [ ] A typed "2 EL Öl" shows "2 tbsp" to an English housemate and groups with a recipe's tablespoon line, on web and iPhone.
- [ ] `apps/mobile/scripts/maestro-seed.mjs` uses the module.
- [ ] `parseIngredientWithDefaults` moves inside `ingredient-line.ts` and isn't exported. Its tests and mocks move to the module.
- [ ] A namespaced `no-restricted-imports` (like `tooling/eslint/features.ts`) at error level forbids `parse-ingredient` outside `ingredient-line.ts`, and it fires in `apps/web` too.
- [ ] **Tests:**
  - the grocery cases above;
  - "Packs" groups with "packs";
  - a lint test or fixture showing the rule fires in `apps/web`.

## Comments
