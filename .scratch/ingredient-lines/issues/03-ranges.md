# 03: Keep ranges

**What to build:** a line keeps its upper amount. See the spec, "Ranges are kept" and "Implementation Decisions".

**Blocked by:** 01

**Status:** done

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
  - [x] the iPhone flow is run on the simulator.

## Comments

- 2026-12-04 (implementer): server rule — an `amountMax` not above `amount`, or with no `amount`, is stored as null (`rangeTop` in `ingredient-line.ts`, used by the repositories, conversions, AI output and the optimistic cache). A client older than ranges sends no `amountMax`: on an update the stored range is kept while the line's amount and unit are unchanged, and dropped once either changes (`amountMaxToStore` in `db/repositories/ingredients.ts`); a new line without the field has none. The editor always sends the field (null to clear).
- Range parsing: shipped language data in `packages/shared/src/lib/range-words.ts` for all 18 languages (to/or, tot, bis, à, a, til, tai, do, до, ~, till, إلى/الى, až/do), not an admin setting (no `ranges` key in the ingredient-words config; a stored config that has one loads, zod strips the key, and an unedited row resyncs from the shipped file on boot). After list markers (and non-fraction leading `a/b`), a leading `A sep B` followed by a letter or `(` (dashes `- ‐ ‑ ‒ – — − ~ 〜` or spaced range words, no third range part, `upper > lower` read alone) is stripped before parsing `B` + rest as a single-amount line; when that parse's amount equals `upper`, its unit and name are kept unchanged, else the line parses as at 2478e685a with `amountMax: null`. `LEADING_QUANTITY` stays in its pre-ticket form because the range step now reads those dashes before multi-word unit matching.
- Conversion unit rule: a range takes the unit its upper end converts to; where that unit's rounding zeroes the lower end or meets the upper, the lower end's unit ("400–500 g" → "14–17 ½ oz", since pounds round both to 1; "50–250 ml" → "¼–1 cup"); ends still equal leave one amount.
- Shows or exports a range: `formatLineAmount` (format-amount.ts) on the web recipe page, cooking mode and share page (`ReadonlyIngredientsList`), print card, iPhone recipe screen, cook mode and search match line; the editor's row text (web and iPhone); the Norish archive writer/reader and shared copies; share links; search snippets; Add to Groceries buys the upper amount (`useServingsScaler`). A step's share, nutrition and cost read `amount`. Web shows no search snippet.
- Left: the iPhone flow `apps/mobile/maestro/recipe-range.yaml` is written but not run (box unticked); typed groceries ("1-2 Äpfel"), edited or recurring, buy the upper amount too since the final pass (`parseGroceryLine` gives a grocery one amount); ranges already lost stay lost.
- Doc items for ticket 06: release note on ranges (shown, scaled, converted in one unit, groceries take the upper amount); docs on ingredient lines (range words are shipped data, not on the admin settings ingredient-words table); the recipe page and Add to Groceries screenshots don't show a range yet.
- 2026-12-04 (review, Standards on Neon low, Spec on Neon high and Opus high, the iPhone flow run on the simulator 3/3): fixed — a line that is not a clean range parses as before the ticket ("Type 405-550", "1-2-3", "1. - 2", glued units, bare ranges), checked against the parse at 2478e685a; range words are shipped data (`range-words.ts`), not an admin setting; conversion takes the upper end's unit and falls back to the lower end's when the ends would meet or the lower rounds to zero; AI conversion cannot invent a range; equal or mixed-form ends (one amount, both ends decimals where one has no fraction); a spaced dash beside a mixed number ("2 ½ – 5"), which the editor reads back; one helper for a line's amount text (`formatLineAmount`, the editor's row too) and its plural (`pluralAmount`); Add to Groceries takes a typed range's upper amount; `useServingsScaler` has no hand-written memo; `amountMaxToStore` takes a number; `ParsedIngredient` carries `amountMax`; the E2E adds to groceries after scaling. Rejected — docs and release notes (ticket 06); the `sql` column expression in `recipe-matches.ts` (a query-builder select on schema columns, one key added). For Mike — step chips show a line's lower amount, as the spec says a step's share does.
- 2026-12-04 (second round, re-review on Neon high with a differential run of about 1,200 lines against the pre-ticket parse): fixed — a range is accepted only when the result equals the two amounts the text says (A and B read alone, upper above lower, no third part, a food without the amounts), else the line parses as at 2478e685a ("1 - 2 - 3", "1 bis 2 bis 3", "1 1/2 bis 2", "1 1/2-2 1/2" are golden lines); a single amount cannot gain a range in conversion (the server converts it as one amount, `convertRange` reads ends not apart as one); near-whole fraction ends ("1 – 1 ½" for 0.999–1.5); the servings scaler's remaining hand-written callbacks. Left — the fallback unit ("10–60 ml" → "2–12 tsp"): the converter picks units by thresholds, with no ordered unit list to walk. Own differential run, old module vs new, 18 languages: 33,400 lines, 6,786 ranges, 0 violations.
- 2026-12-04 (third round, after an independent differential run found 270 violations in 19,793 lines): the range is taken off the front before parsing and the rest is parsed as a single-amount line, so a range line's unit and name are the single-amount line's by construction; own differential: 77,449 lines, 31,067 ranges, 0 violations.
- 2026-12-04 (gatekeeper): closed after a third re-review (Opus high, its own differential of 60,000 lines against the pre-ticket parse: 0 violations). The iPhone flow ran 3/3 on the iPhone 18 Pro simulator at 8c879f05c, before the parse rewrite; it runs again in the final pass. Accepted — "10–60 ml" converts to "2–12 tsp" (the converter has no ordered unit list to walk); ".5" reads as an amount; a glued unit with no food keeps the junk name a single amount already gets ("300ml" → "ml 300ml"). For Mike — step chips show the lower amount; "～" (fullwidth) is not a range separator; "1,000-1,500 g" reads as 1–1.5 g because a thousands comma was already read as a decimal before this run.
