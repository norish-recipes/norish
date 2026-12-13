# Final pass: Pantry expiry dates and amounts

Run of 2026-12-13/14 on `rc/0.29.0`, from `6bd4575dd`. Built: tickets 02, 03, 04, 05, 08. Not built: 06, 07, 09 (wait on the canvas picks in 01), 10 (needs a decision).

## Whole-branch review of `6bd4575dd..976c18800`

Standards by Haiku, spec by Opus (high), ticket 08's last round by Opus (high). The cross-model review by Astra 6.3 follows once its quota is back.

Fix:

- P1 (spec, high): the Pantry stores a unit as typed, not as its id, so "kg" and "kilogram" are two entries and never add up. Units are stored as a Grocery's are (`storedUnit`), on the server and in the hook.
- P2 (spec, medium): the purchase-amount field and the parsed grocery name read an edited line without the line, so "5trossen tomaten" on a line whose unit is "trossen" loses its amount there while the save keeps it. Both read it as the save does.
- P3 (spec, the gatekeeper's rule from ticket 05 narrowed): the glued-number rule also took amounts that used to read right ("6eggs, beaten" was 6 of "eggs, beaten"; edited onto a line it now keeps the line's old amount with "6eggs" in the name). The rule fires only where the old reading was never right: a number hyphened to a word that is no unit or size ("7-up"), "%" ("100% juice"), and a text that is one glued word ("7up"). A glued number followed by more words reads as before this branch ("6eggs, beaten", "3cdas azúcar", and so "3in1 coffee" as 3 of "in1 coffee").
- P4 (ticket 08 re-review): Dutch capitalises "ijs" as "Ijs" at the start of the sentence. Dutch takes the colon form for every count.
- P5 (ticket 08 re-review): tests for the five uncovered behaviours listed in ticket 08.
- P6 (standards): the dated-and-held test is written twice in `pantry-notifications.ts`; the date shape twice in `pantry-text.ts`; the plain-add rule restated in `use-pantry-field.ts`; `keyOf` copied into the mobile fake server; Pantry fixtures built by hand where `createMockPantryIngredient` can be imported.
- P7 (standards): dead code: `PantryIngredientEditInput`, `PantryIngredientUseUpInput`, the `dateInTimeZone` re-export in `apps/web/lib/reader-today.ts`, exports used only in their own file.
- P8 (standards): three `as never` in tests this branch added; two comments over two lines.
- P9 (standards): one concept under two names: "reminders" and "notifications" (the spec says notifications); `kept` for the winning run-out entry and `keptIncoming`; `pantryDate` for the reader's day.

Rejected:

- The expiry rule exists in TypeScript and in the coverage query: the query has to filter in the database; both are tested.
- Raw SQL in `pantry-coverage.ts` (the recursive query, `unnest`): there before this branch, and the query builder has no recursive form.
- "On the list" in names: 79 of the 86 uses predate the branch.
- `markUsedUp` against the glossary's "run out": using up is the spec's action, run out the state it leads to; throwing away is "the same action under another name".
- `tx.select` in `pantry-races.test.ts`: a race test's own read.
- `useForeground` beside three older `AppState` listeners (sign-in, version check, calendar widgets): code outside this spec that can't be checked here without a device.
- `setStock`, `amount`, `unit`, `expiryDate` of `usePantryField` have no caller: tickets 06 and 07 are their callers.
