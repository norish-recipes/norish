# 02: Groceries on the one parse, and the lint guard

**What to build:** typed and edited groceries go through the shared module and store unit ids, and a lint rule keeps every future path on it. See the spec, "Groceries store unit ids" and "Keeping it in one place".

**Blocked by:** 01

**Status:** ready-for-agent

- [x] These call the module and store its unit id:
  - server `groceries.ts` and `recurring.ts`;
  - client `use-groceries-mutations.ts` and `use-parsed-grocery-name.ts`;
  - web `grocery-purchase-amount.tsx`;
  - Add to Groceries' line edit, where `parseEditedIngredientLine` is replaced and keeps "what the text doesn't say stays the line's".
- [x] The server turns every incoming grocery and recurring-grocery unit into an id with `normalizeUnit`: tRPC create, REST `POST /groceries`, `createRecurring`, `updateRecurring` and the offline replay.
- [x] Edit fields show the translated unit: `edit-grocery-panel.tsx`, mobile `edit-grocery-screen.tsx`, `formatEditableIngredient`.
- [x] Grouping compares unit ids; a unit the map doesn't know groups case-insensitively. `normalizeUnitForGrouping` no longer parses.
- [x] A typed "2 EL Öl" shows "2 tbsp" to an English housemate and groups with a recipe's tablespoon line, on web and iPhone.
- [x] `apps/mobile/scripts/maestro-seed.mjs` uses the module.
- [x] `parseIngredientWithDefaults` moves inside `ingredient-line.ts` and isn't exported. Its tests and mocks move to the module.
- [x] A namespaced `no-restricted-imports` (like `tooling/eslint/features.ts`) at error level forbids `parse-ingredient` outside `ingredient-line.ts`, and it fires in `apps/web` too.
- [x] **Tests:**
  - the grocery cases above;
  - "Packs" groups with "packs";
  - a lint test or fixture showing the rule fires in `apps/web`.

## Comments

- 2026-12-04 (implementer): units are normalised once in `createGroceriesData` (tRPC `create`, REST `POST /groceries`, offline replays of either, recipe and Add to Groceries adds, a split name's other foods) and at the top of `createRecurring`/`updateRecurring`; `update` and `detachRecurring` store the module's parse. The merge into an open line compares grouping keys, so an old "EL" row takes a new "tablespoon" add. The Add to Groceries edit is `editedIngredientOf`: no amount in the text keeps the line's amount and unit, an amount without a unit drops the unit (the old splitter took the next word as the unit), an amount alone keeps the name; "500 g" alone now names the food "g". Typed groceries get the heading rule ("Eggs:" is "# Eggs"). The lint rule also catches `require()`/`import()` through a namespaced `no-restricted-syntax`; `packages/shared/eslint.config.ts` exempts `ingredient-line.ts`.
- Writes and what they accepted: `create`/REST/replay take `unit: string | null` — an id, a map word in any case or language, an unknown word, `""`, `null` — and now store id, id, the word as sent, `null`, `null` (before: as sent, `""` kept). `update`/`detachRecurring` take raw text and now store the id (before: the word as typed). `createRecurring`/`updateRecurring` map the same way; an `updateRecurring` without `unit` leaves it alone. Toggle, reorder, store moves and deletes, `assignToStore`, `markAllDone`, `checkRecurring`, the recurrence scheduler and household merge write no client unit.
- Old rows keep "EL"/"Packs" until ticket 04: the list shows them as stored (`formatUnit` passes an unknown id through), they group and merge with id rows through the map, and editing one stores the id.
- Moved tests no longer assert `quantity2` (ranges, ticket 03). Left for ticket 06: the AGENTS.md line the spec names, and a release note that typed grocery units now translate and group.
- 2026-12-04 (review, Standards on Neon low, Spec on Neon high and Opus high): fixed — the Add to Groceries edit keeps what the text doesn't say (an amount alone keeps the unit and name, an amount and unit word keep the name, a name of its own is a full line, and text with no amount keeps the line's amount and unit), and an edit's empty unit is not replaced by the line's; groceries never become headings (`parseGroceryLine` in `ingredient-line.ts`, used by every grocery path); one unit-word lookup, `storedUnit` in `ingredient-line.ts`, for the parse, field writes and grouping (`lbs` → `pound`), checked equal to the parse over every library and default-map spelling; unknown units fold with `foldUnitWord`; an unchanged grocery edit (text, Store, amount bought and repeat as they were) writes nothing; lint tests for severity, deep paths and the rule itself; list tests on web and iPhone with the real parse and formatter (mobile gains `@norish/config` as a dev dependency for the default map); `useMemo`, comments, a narrowed private parse. Accepted — `""` units store `null`; every grocery and recurring reader (grouping key, merges, `shownAmount`, line cost, the formatter, recurring copies, the OpenAPI schema) treats `""` as `null`. Rejected — a merge into an old "EL" row keeps "EL" (ticket 04 maps stored units). Routed to ticket 03 — the moved range tests assert the upper amount again. Open for Mike — a grocery typed before the client has ever cached the units map stores its unit in the name (older than this ticket). Changing a row's text still re-parses it, so "2 Trays eggs" edited to "3 Trays eggs" becomes a food named "Trays eggs" (it did before this ticket too), as does an unchanged text saved with a new Store or repeat.
- 2026-12-04 (second round, re-review on Neon high): fixed — a row's unknown unit survives an edit in Add to Groceries, the grocery edit (`update`, `detachRecurring`, read against the stored row) and its optimistic entry (`update`, `detachRecurring`, `updateRecurring`, read against the cached row) through one function, `parseEditedGroceryLine` in `ingredient-line.ts`: with no parsed unit, a line unit the map doesn't know, and a name that opens with that word, the unit stays and the name is the rest; "0" is not a name (a leading zero is no amount, as in the recipe editor, and keeps the line's unit and name); the unknown-unit grouping tests use "Trays", which neither the map nor the parser knows, rendered on web and mobile.
- 2026-12-04 (third round, re-review on Neon high): fixed — the unknown-unit rule asks the shared lookup (`storedUnit`) and compares folded words; a typed zero is handled as an amount that says none.
- 2026-12-04 (third re-review, Opus high, a matrix of 14 lines × 57 texts): both functions hold. Accepted as they are and pinned by tests — a known unit typed with no amount stays in the name ("EL Öl" on a tablespoon line), as the old function did; "3 Trays of eggs" keeps "of eggs". Not this ticket — the parser reads "2x eggs" as a food named "x eggs" (older than this run; for Mike).
