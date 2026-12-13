# 04: What counts as in the pantry, and Ingredients at home

**What to build:** expired and run-out food stops counting for recipes, and recipes that use up expiring food come first. See the spec, "Three questions, not one", "The reader's date" and "Recipes".

**Blocked by:** 02

**Status:** done

- [x] _In the pantry_ and _kept_ are separate helpers, and every caller of `pantryIngredientFor` and `coveredCte` uses the one it means.
- [x] Add to groceries puts lines whose food has expired or run out among those to buy, ticked, on both apps and when adding all at once.
- [x] "From your recipes" and the catalogue matches offer no food the household keeps in any state.
- [x] The **Ingredients at home** filter, in the Library and in a cookbook, orders by the spec's score, then by share. With no dates in the Pantry the order is exactly today's. Paging neither repeats nor skips a recipe.
- [x] The query carries the reader's date only with the filter on. The server-seeded first page and the client key the same query, also just after midnight in another time zone.
- [x] **Tests:** units for the helpers; repository tests for the order with a kind of food, alternatives, several entries, and expired and run-out entries; an E2E of the filter with an expiring food.

## Comments

- Each covered line scores once, using the earliest usable expiry across entries, kinds and alternatives. A line needing several foods still needs all of them.
- Both lists keep their offset cursors. Recipe id breaks remaining ties after the existing sort.
- Older clients omitting the day get the date in the reader's time zone. Unfiltered reads keep their keys.
- No deviations or outstanding work. All six gates and three runs of the expiry E2E passed at 4c8eb1692 and 082e82aa8 together.
- Gatekeeper, 2026-12-13: implemented by Astra 6.3 in 4c8eb1692, 082e82aa8; reviewed by Haiku (standards) and Opus (spec). The score, the order, the seeding and the helper split match the spec. Dispositions:
  - fix (bug): the "In groceries" mark is lost in Add to groceries for a food that expired or ran out (`use-grocery-lines.ts:44-48` asks _in the pantry_ where it means _kept_; both rows draw the keep button before the mark).
  - fix (bug): with the date in the key, the filtered list cached yesterday is gone offline the next day; the Library and a cookbook show their empty state.
  - fix: tests for expired and run-out food through `useLinesToBuy` and add at once, `listPantrySuggestions` with such food, the client hook's date key, a "together" line with an expiring food.
  - fix: the reader's-day fallback repeated in three routers; the `today` spread in two contract files; `today` declared in two zod schemas; the E2E's own copy of `toggleFilter`; "neither expired nor run out" spelled twice in `lib/pantry.ts` and switched by `today === undefined`; unnamed 7, 32 and -1 and the twice-checked mode in `pantry-coverage.ts`; share and score computed by separate copies of the scoring query; `useToday`'s unused `serverToday`; `reader-today.tsx` reduced to a pass-through; import paths.
  - reject: ADR-0036 "No other rule may be added beside them" is the committed text; the working-tree ADR names kept as the third question and lands with this work.
  - reject: renaming `pantryCoverage`; the name is older than this ticket.
  - reject: the E2E's "tomorrow" in UTC; it is never before the reader's today.
  - correction to the note above: a client that sends neither a day nor a time zone (the 0.28 iPhone app) gets the server's date, not the reader's. Nothing on the server can fix that.
- Kept foods already in groceries keep their mark even when ticked to buy. Across midnight both lists show the latest matching cached day until the new read succeeds.
- Share and expiry score come from one lateral join per statement. Filtered cookbook pages load cards by ordered id, as the Library does.
- Gatekeeper, 2026-12-13, fix round 1 (0295569a3..090024844) re-reviewed by Opus. The one-join SQL returns the same rows, order and totals; the shared helpers and the date seed hold; the mark is on screen. Dispositions:
  - fix (bug): with the filter on, changing search, sort or another filter blanks the list to the skeleton (`use-list-pages.ts:39` dropped `keepPreviousData` for dated queries).
  - fix (bug): the held list is picked by `dataUpdatedAt`, which every cache-wide write resets, so an older day can win; pick by the key's day.
  - fix (bug): nothing subscribes to the held list, so a recipe deleted while it shows stays on screen.
  - fix (bug): `use-grocery-lines.ts:47` checks only the first kept entry, so "onion" with red onion run out and yellow onion in groceries loses its mark.
- Same-day changes keep previous rows as placeholders. Across midnight the latest earlier matching day stays live for edits, even with fewer pages, without paging. Any matching kept food in groceries marks the line.
- Gatekeeper, 2026-12-13, fix round 2 (15f2195d5, 50e0f332e) re-reviewed by Opus. The day pick, the observed held list and the mark hold. Dispositions:
  - fix (bug): changing the search while a held day shows blanks the list (`use-list-pages.ts:58` drops the previous rows whenever the day differs).
  - fix (bug): turning the filter on offline keeps the unfiltered rows where a matching held day exists (`use-list-pages.ts:61`); my precedence was wrong. Now: today's data, else the held day of the same query, else the previous rows.
  - Third round, so it goes to Opus; the final whole-branch review reads this hook again.
- Gatekeeper, 2026-12-13: round 3 by Opus (f2fabc025) is one hook and its tests; it carries `"use no memo"` because the compiled hook cached the held-day lookup. Not re-reviewed on its own; the final review reads it. Exit gates green at f2fabc025. Done: 4c8eb1692..f2fabc025.
