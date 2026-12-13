# 05: Reading amount, unit and date from the text

**What to build:** "2 loaves bread 18-12-2026" becomes a name, an amount, a unit and a date as you type. See the spec, "Reading the text".

**Blocked by:** 03

**Status:** done

- [x] A shared helper takes a full numeric date off the end of the text in the reader's locale order and gives the rest to `parseGroceryLine`. What it can't read as a real date stays in the name.
- [x] `usePantryField` holds the text and the three fields. They follow the text until the reader changes one; that one then keeps its value until the entry is added.
- [x] The catalogue is searched on the name that is left, and picking a food from it keeps the amount and date.
- [x] A kept food can be added again when the text or the fields carry an amount or a date. A plain name of a food still at home can't, as today.
- [x] A text naming several foods gives each the amount and date.
- [x] **Tests:** units per date order among the app's locales, 31-02, a date in the middle, no year, "7-up"; hook tests for a changed field.

## Comments

- `readPantryText` (`@norish/shared/lib/pantry-text`). `usePantryField` gives `typed` (the name left), `amount`, `unit`, `expiryDate` and `setStock`; both Pantry screens narrow the list on `typed`.
- A word ending in three numbers joined by one separator, alone or after a letter ("31-02-2026", "bread18-12-2026"),
  or a yearless pair at the end, stays in the name. Mixed separators and other glued dates are the parser's.
- Typed "7up", "7-up cola", "100% juice" are names: a text of one glued word, a number hyphened to
  words, or "%". A number glued to a unit or size the map knows ("2kg rice", "2-large eggs"), to an
  edited line's own unit ("2zak") or to a word with more after it ("6eggs, beaten", and so "3in1
  coffee" as 3 of "in1 coffee") is an amount. Recipe lines: unchanged.
- A name over 100 characters, typed or kept, disables add and clears nothing.
- "Food still at home" means not expired and not run out: a plain name of either can be added again. Amounts round to 3 decimals; one the column can't hold disables add.
- "From your recipes" rows add the food plain (`keepPlain`): no amount, unit or date.

### Gatekeeper, 2026-12-13: review of `7b871b727..9feaefe3a`

Implemented by Sonnet (medium). Standards review by Haiku, spec review by Astra 6.3 (high, 666 inputs of its own against `parseGroceryLine`).

Fix:

- F1 (spec, high): the placeholder word changes how the rest reads ("31-02-2026 1,000 g rice" gives 1 g; "2 31-02-2026 kg rice" loses the unit; a text of only `norishheldword` breaks). The placeholder goes: date-like words are taken out, the rest is parsed as written, and the words go back on the end of the name.
- F2 (spec, high): the "7-up" correction also swallows "2kg rice 2kg" and "2x eggs 2x". It goes; "7-up" is fixed where the fault is, in `ingredient-line.ts`, so the groceries field reads it right too.
- F3 (spec, medium): mixed separators ("18-12/26") and a month-first pair ("12/18" in US English) slip past and become amounts. A date-like word is three numbers joined by any of `-`, `/`, `.`; a pair at the end is a day and month when it is a real one in the locale's order. Decided by the gatekeeper: this replaces the "falling pair" rule, so "milk 3/2" and "milk 1.5" at the end stay in the name. In the Pantry a yearless date at the end is likelier than a trailing fraction, and the fields show which it was.
- F4 (spec, high): picking a catalogue food with an amount the column can't hold sends it and clears the text. `keep` refuses while the stock is invalid.
- F5 (spec, medium; the implementer's own note): "From your recipes" rows take the draft's amount and date. They add the food plain.
- F6 (standards): the amount's lower bound is written twice; one `PANTRY_AMOUNT_MIN` in `pantry.ts`.
- F7 (standards): the rounding to three decimals repeats `combinePantryAmounts`; one exported helper in `pantry.ts`.
- F8 (standards): the hook builds a stock by hand where `pantryStock()` exists.
- F9 (standards): `NOTHING` is declared in two test files; one shared.
- F10 (standards): `Intl.DateTimeFormat` is built on every keystroke; the date order is kept per locale.

Rejected:

- "2 bread, milk 18-12-2026" resolves only bread (spec, high). The resolver joins foods on words ("bread and milk", which gives each the amount and date), not on commas; that is how it reads every line today and not this ticket's to change. Reported to Mike.
- A pair in the middle of the text ("milk 18-12 open") reads as an amount. It can't be told from a range or a fraction there; when in doubt it is not a date.
- A date glued to another word ("2kg18-12-2026", "(18-12-2026)") is not read. When in doubt it is not a date.
- Typed "-2 milk" reads as 2, "0 milk" as a name: `parseGroceryLine`'s reading, the same in groceries.
- The iPhone stores an amount and date with no field showing them (standards). The fields are ticket 07; this ticket is the reading. Reported to Mike, since 05 without 06/07 should not ship.
- `searchPantry(items, typed, …)` in both screens (standards): one existing line each, with only its argument changed.
- `pantry-text.ts` mixes date, shielding and rounding (standards): the shielding and rounding leave it with F1, F2 and F7.
- Dates written with spaces, a suffix or direction marks (ko, cs, bg, ar native formats) are not read. The spec asks for the compact numeric form only.

### Gatekeeper, 2026-12-13: re-review of the fix round `9feaefe3a..db422da4d`

Re-review by Astra 6.3 (high, 40,929 reader inputs over 19 locales, old and new parser compared). F4 to F10 fixed. Round 2:

- R1 (high): the "7-up" rule sits in `parseLine`, which reads recipe lines too, so "2-pound chicken", "400-g can tomatoes" and "1-inch piece ginger" lose the amount they scale by. The gatekeeper's brief put it there ("for every caller"); wrong. It moves to `parseGroceryLine`, the typed fields only; recipe lines read as before this ticket.
- R2 (high): names the Pantry took whole before this ticket now come apart: "7up" gives 7 of "up 7up", "3in1 coffee" 3 of "in1 coffee", "100% juice" 100 of "% juice". Same rule as R1, widened: in a typed field a number glued to what follows is an amount only when a unit or a multiplier was read from it.
- R3 (high): three numbers joined by mixed separators collide with amounts ("1-2.25 kg rice", "10-1/2"), and the year-digit rule misses year-first two-digit dates ("26-1-2 milk" in Swedish and Korean). A date-like word is three numbers joined by the same separator twice, any number of digits. This reverses F3's "any mix": "18-12/26" goes to the parser; when in doubt it is not a date.
- R4 (medium): a name the parser makes longer than the 100 characters the contract holds is sent and the text cleared. Add is refused, as for an amount that can't be held.
- R5 (medium): the text is re-joined on single spaces even when nothing was taken out. Untouched text goes to the parser as typed.

Rejected: "5 spice powder" reads as 5 of spice powder. A number and a space is an amount in every typed field; reported to Mike.

### Gatekeeper, 2026-12-13: re-review of round 2 `db422da4d..ed4d6d584`

Re-review by Astra 6.3 (high, 220 typed lines old against new, 41,174 reader inputs). Recipe lines: zero differences from before the ticket. R1, R2, R4, R5 fixed. Exit verify (Haiku) at `ed4d6d584`: all six gates exit 0. Round 3, on Opus since two rounds on Sonnet left findings:

- S1 (high): a number hyphened to a unit or size the map knows ("1.5-liter soda", "2-large eggs") loses its amount in the typed fields. It reads as before the ticket.
- S2 (high): an edited grocery line whose stored unit the map does not know ("2zak rijst" from a line with unit "zak") loses amount and unit, because the glued rule runs before `keptUnit`. The line's own unit is recognised first.
- S3 (high): `DATE_LIKE` is not anchored to the word, so "2kg(26-1-2) rice" is taken out whole and loses 2 kg. Only a word that is the three numbers and nothing else is date-like; a date glued to anything goes to the parser, as already decided above.

Accepted, decided by the gatekeeper and reported to Mike: a number glued straight to a word the map does not know ("3cdas azúcar") is now a name with no amount in the typed fields, where it was 3 of "cdas azúcar". It can't be told from "7up", which read as 7 of "up 7up"; a whole name that reads right beats an amount with a broken one.

### Gatekeeper, 2026-12-13: closed at `25992d25a`

- Round 3 (Opus, `874fd97bb`, `12cb0f3a6`): S1 to S3 fixed. Not re-reviewed on its own; the final pass reads `parseGroceryLine` and `pantry-text.ts` again.
- Round 4 (Sonnet, `25992d25a`), the gatekeeper's own correction of S3: a date glued after a letter ("bread18-12-2026") went to the parser as 12 of "bread18"; the word now stays whole in the name.
- Gates at `25992d25a`, run by the round-4 fixer with logs kept: `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build` all exit 0.
- Left as they read in groceries before this ticket, reported to Mike: "2dl" alone is 2 of "dl 2dl"; "6-pack bier" is 6 of "-pack bier" (a hyphen between number and unit stays in the name).
- Range `7b871b727..25992d25a`, 12 commits. 18 findings fixed, 9 rejected or accepted with a reason above.
