# Final pass: Pantry expiry dates and amounts

Run of 2026-12-13/14 on `rc/0.29.0`, from `6bd4575dd`. First half: tickets 02, 03, 04, 05, 08 (to `e7896ede3`). Second half, below under "Second half": tickets 11, 06, 07, 09. Ticket 10 is closed as its own later spec.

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

Answered 2026-12-14:

1. Done: Docker restarted, X1 and X2 fixed, all gates and the whole E2E pass at `e7896ede3`.
2. Ticket 10: the engine-level change, as its own spec. Closed here.
3. Ticket 05 ships with 06 and 07, which are next.
4. The spec's example is now "2 kg flour 18-12-2026"; no loaf unit.
5. The glued-number rule stays as built.
6. A day-and-month pair at the end stays in the name.
7. A comma splits foods in the Pantry's field, as "and" does. To build.
8. Notification wording: explained to Mike again; no answer yet on a native read of the 17 model-written locales.
9. The time-zone lag until the next foreground is fine.
10. Splitting a food copies the whole amount to every part: fine.
11. The nightly refresh holding the tree lock: fine.
12. The parked `tentative` remove: fine.
13. The 0.28 iPhone app reading the server's date until it is updated: fine.
14. `CONTEXT.md`, ADR-0036, `spec.md` and tickets 06, 07, 09: committed.
15. Gemini and Astra review only from now on; they implement nothing (low quotas).
16. The device pass goes with ticket 07.

## Second half: tickets 11, 06, 07, 09 (2026-12-14)

Ranges: ticket 11 `f1967efaf..cd8a088ed`; ticket 06 `36a749950..dcf5e9385`; ticket 07 `a1d762c9e..b2ca62374`; ticket 09 `c52592dc5`, `d95026b33`, `5b7987555`, `e60c40ec3`; final fixes `5d726e926..6fbe2d6ff`. Each ticket's `## Comments` holds its reviews, findings and rejections.

Models: implementers and fixers Claude (Sonnet medium, Opus medium, Opus high where a mechanism did not converge); Standards Haiku; Spec and re-reviews Astra 6.3; final Spec Opus high; cross-model Astra 6.3 high with its own model check; verifiers Haiku. Gemini was out of quota.

### Whole-branch review of `e7896ede3..529211298`

Cross-model (Astra, 20,000 random sequences of two members on one food against the real folds and merges): both clients equal the server after a reread, totals hold, a replayed request changes nothing. Spec (Opus high): nothing found in the invariants beyond F2, the upgrade path, or the spec's checkboxes.

Fixed in `5d726e926..6fbe2d6ff`:

- F1 (spec): the released 0.28 app counted run-out food as at home and removed a whole food through a "duplicate" row. The 0.29 apps read `pantry.entries`; `pantry.list` answers the 0.28 app one at-home entry per food.
- F2 (spec): a replayed add whose answer was lost doubled its amount. An add whose id is stored changes nothing.
- F3 (spec): the phone-width web "Add to pantry" pill worked before the Pantry was read.
- F4 (cross-model): an add answered after a household switch landed in the new household's cache.
- F5 (cross-model): realtime events out of order could leave two run-out entries, or an empty food, with no reread. The cache now rereads whenever it has to drop a row to keep the server's rule.
- F6 (cross-model): an unsynced comma list could open as one food under customised joining words.
- F8 to F13 (standards): one shared home for the shown foods, the on-list check and the Add screens' selection; tests for the large-text layout; comments cut to two lines and to what the code does; unused test ids and exports; one helper for a typed number.

Reverted: F7, `988a5af47` in `6fbe2d6ff`. To write "1 liter" for "1l" it added a singular form for every unit in every locale, which changed recipe pages and the parser. An amount of exactly 1 keeps the unit's short form, as before this spec, app-wide.

Rejected or recorded as limits:

- A second change sent before the first one's answer can match a housemate's version; a reread while a write is Queued can hide its optimistic row until it syncs. Both are the engine-level offline work of ticket 10's later spec.
- The 0.28 app: it hears no "used up" event, so its Pantry is stale until its next read; it does not list a food that has only expired entries; a removal of a run-out food a housemate restocked removes nothing.
- A replayed add that had folded into another entry adds up again if its idempotency record was lost; a replayed restock's second answer omits the removed run-out entry (the cache drops it anyway).
- A write started before the household loads has its answer dropped; the settlement reread repairs it, as for groceries.
- A custom joining word removed while an add is unanswered lets that list open as one food.
- The idempotency record's 7-day window (ADR-0002); a card Pressable without a label (the label was read from the accessibility tree on the simulator); the per-app expiry tone class.

### Checks at `6fbe2d6ff` (a separate verifier)

`deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build`; `apps/mobile` `tsc --noEmit` and `test`; `apps/docs` `format` and `build`: all exit 0. The whole E2E under `CI=1 TZ=UTC`: shards 127, 71, 121 and 71 passed, base path 11 passed, none failed. `apps/docs` `format` and `build` again on `e60c40ec3`: exit 0.

Device: three passes on the iPhone 18 Pro and iPhone Duo simulators during ticket 07 (every Pantry Maestro flow three times each, all passed), one during the screenshots, one after the final fixes (see the end of this file).

### Not run

- A real 09:00 delivery: the simulator's time zone was shifted to bring 09:00 close. A tap on the notification was done from the lock screen and a cold start, not from a banner.
- VoiceOver by ear: labels were read from the accessibility tree.
- A real device; a TestFlight build.
- No review of the final fix round beyond Astra's re-review (5 findings, all recorded above as limits).

### Open items for Mike (second half)

1. Save is one server procedure, all or none; a refused save says "changed elsewhere" and reloads. Decided by the gatekeeper after two fix rounds did not converge.
2. A restock is a new entry and the run-out one goes; `pantry.addFood` and `pantry.entries` sit beside `pantry.add` and `pantry.list`, which stay for the 0.28 app.
3. The notification has no title, so iOS shows "Norish" as on the board; its body is "Expires tomorrow: milk" for one food.
4. The Library card reads "Expires tomorrow: Chicken", not the board's "Chicken expires tomorrow"; counts read "6×"; units follow the `unitStyle` preference ("500 grams"), and an amount of 1 uses the short form ("1l"), which is the formatter's rule everywhere.
5. Whether the greyed run-out card with Restock on the list also felt off (asked 2026-12-14).
6. Typing "onions, diced" in the Pantry adds two foods; an unsynced "bread, milk" shows as "bread and milk" and opens nothing until it syncs.
7. On the folded Duo in French the "Dans les courses" chip truncates to "Dans les c…".
8. At the largest text size, outside the Pantry: Recipes home, the Library header and its grid/list switch, and the Add to groceries header overflow or clip. There before this spec.
9. The 17 model-written notification locales have had no native read.
10. The shared web `Panel` now moves focus into itself on open and back on close, for every panel.

### After the final check on the simulator (`8e3ccc2d2..051aabeb0`)

- The Pantry flows and a hand check ran on the iPhone 18 Pro simulator at `e60c40ec3`: all hand checks held. `pantry-add-from-sheet` failed 1 of 4 runs. Reproduced at 3 of 20: typing through Maestro hides the keyboard, which returns about a second later and lifts the sheet, so a tap aimed before that lands on the old spot. The flow waits for the keyboard now (`93d2b1680`): 20 of 20, and the four other Pantry flows 3 of 3. No app code was wrong.
- Found on the way and fixed in `051aabeb0`: a text of only an amount or a weight or volume unit ("t", "c", "g", "2 g") enabled Add while the server refuses it. The field asks the server's rule (`namesNoFood`). Gates all exit 0; E2E `pantry` and `pantry-expiry` 15 passed. The whole E2E was not run again after this commit.
- Left: a word on the household's junk pile, or HTML-only text, is still refused only by the server. Typing "2g" alone reads its name as "g 2g".
