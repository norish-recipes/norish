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

## Fix round `093458d2d..322b62840` (Opus, 12 commits)

P1 to P9 done. Gates at `322b62840`: `deps:cycles`, `format:check`, `lint`, `typecheck`, `build` exit 0. `test:run`: every package that needs no container passes; `api`, `auth`, `queue`, `shared-server`, `trpc` could not run because Docker Desktop went down when the disk filled (their failures are all "Failed to start PostgreSQL container" or Valkey `ECONNREFUSED`).

## Cross-model review of `6bd4575dd..322b62840` (Astra 6.3, high; 2,994 inputs old against new)

No differences from before the branch outside the three cases of the glued-number rule; recipe parsing is byte-identical; eight tests fail when their behaviour is removed.

Fixed in the last round below:

- X1 (high, small): turning an edited grocery into a recurring one reads the text without the line, so "5trossen tomaten" on a line with the unknown unit "trossen" is saved as 5 of "trossen tomaten". It reads as the save and the picker do.
- X2 (medium, read from the code only): an add resolves its spelling before it takes the tree lock, so a spelling moved in between can leave an entry under food A with B's spelling. To be shown with a race test first, then fixed by reading the spelling's food again under the lock.

Rejected:

- With the units not loaded yet, the optimistic list shows "kilogram" and "kg" as two rows until the write settles. It settles to the server's one row; units load at start.
- "1½-inch", ".5% yogurt" and a typographic hyphen ("7‐up") still read as before the branch. The rule stays narrow on purpose: digit-led numbers, the keyboard's hyphen.
- A rejected edit whose reread also fails twice keeps the wrong amount until the next read that succeeds. The list is marked stale, so the next focus or reconnect reads it.
- An edit or use-up of an entry whose spelling was moved to another food in the meantime succeeds. The entry is the one the member saw; the move changed which food its text means, not the entry.

Added to ticket 10 as two more known sequences, both passing states that settle right: a housemate's fold arriving as update-then-removal while a local write is pending shows 2+1 before 2; a use-up followed at once by a restock, with a housemate's add in between, shows an empty Pantry for a moment.

## Last round `4992ae1c1..e7896ede3` (2026-12-14, Docker back)

- X1 fixed in `4992ae1c1`: `createRecurringGrocery` takes the line the text edits and reads it as the save does.
- X2 fixed in `f8f107194`: a race test showed it ("a spelling move races an add of that spelling: move first"). The add now takes the shared tree lock first and reads each spelling's food under it. Two older tests pinned the old outcome, a refusal as stale and a second try; an add now follows a merged spelling into its target at once. The household check covers the food as sent and the spelling's food.
- `e7896ede3`, not from this spec: the whole E2E failed two calendar tests in shard 1, and fails them every Monday (CI did on 2026-11-30). At three columns a Monday's row is the fifth of its range and the timeline draws from the second, which counted as an approach to the past edge, so the calendar read twelve days further back as it opened. The desktop past edge is now 0 rows. A new test opens the calendar on a Monday through `?day=`, so it runs on any day; it fails without the fix.

At `e7896ede3`: `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run` (database suites included) and `build` exit 0. The whole E2E under `CI=1 TZ=UTC`: shards 126, 71, 118 and 71 passed, base path 11 passed, none failed or skipped.

## Not run

- Anything on a device or simulator: the notification prompt, delivery at 09:00, a tap from a cold start, the switch's layout.
- The docs app's gates: no docs ticket in this run.
- No review by Gemini after ticket 03's second round (quota); ticket 08's fix round was re-reviewed by Opus only, then covered by the cross-model review above.

## Open items for Mike

1. Done: Docker restarted, X1 and X2 fixed, all gates and the whole E2E pass at `e7896ede3`.
2. Ticket 10: the offline-queue sequences. Recommended: an engine-level change as its own spec.
3. Ticket 05 should not ship without 06/07: amounts and dates read from the text are stored but no field shows them.
4. "2 loaves bread 18-12-2026", the spec's own example, reads as 2 of "loaves bread" with no unit: the default units have no loaf. Add the unit (it also changes how recipe lines read), or change the example.
5. Typed fields, groceries included: "7-up", "100% juice" and a lone "7up" are now whole names. The cost: a lone "2V8" or "2Omega3" (a name ending in a digit) is also a whole name where it used to be 2 of "V8", and "2-kg-pack rice" loses its amount. "5 spice powder" is still 5 of spice powder; "2dl" alone still 2 of "dl 2dl"; "6-pack bier" still 6 of "-pack bier".
6. A pair at the end of the Pantry text that is a real day and month in the locale's order stays in the name ("milk 18-12", and so "milk 3/2" and "milk 1.5").
7. "2 bread, milk 18-12-2026" adds bread only; "bread and milk" gives each the amount and date.
8. Notification wording: one food reads "Expires tomorrow: eggs", Dutch uses the colon form for every count ("Nog tot morgen houdbaar: ijs en eieren"). The other 17 locales were written by a model and want a native reader.
9. Changing the phone's time zone without opening the app leaves the old 09:00 until the next foreground.
10. Splitting a food copies the whole amount to every part (ticket 02).
11. The nightly catalogue refresh holds the ingredient tree lock, so Pantry writes wait seconds on a night the taxonomy changes (ticket 02).
12. A `tentative` remove whose add was stored and then deleted by a housemate parks as a conflict to dismiss (ticket 03).
13. The 0.28 iPhone app sends no date or time zone, so its "in the pantry" filter uses the server's date; it also counts run-out food as in the pantry until it is updated.
14. `CONTEXT.md` and ADR-0036 are edited but uncommitted in the checkout (another session's); `spec.md` and tickets 06, 07, 09 are untracked. They should land with this work.
15. OpenAI is Astra 6.3 only, as asked. I also used it where Gemini would have reviewed (Gemini's quota is out until about 2026-12-16 13:30). Say if you would rather wait for Gemini.
