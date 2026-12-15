# 02: Barcodes on the server

**What to build:** a code can be read for a household and taught by an add, with Open Food Facts' answers shared across the instance. See the spec, "Barcodes in the catalogue", "The lookup" and "API", and ADR-0042.

**Blocked by:** none

**Status:** done

- [x] The schema and a generated migration: a household's Barcodes (household, code, food, pack amount and unit) and the instance's Open Food Facts answers (code, product name, pack quantity and unit, ingredient tags). Query builder only.
- [x] Choosing the food from an answer's tags, as a pure function: the most specific seeded food on one line of kinds, else the product name, else nothing.
- [x] The lookup: v3 endpoint, Norish's User-Agent, one request per new code, no retries; not found, busy or failed gives nothing. A switch in the admin Catalogue section, kept in server config, on by default.
- [x] A Pantry procedure reads a code for the member's household; `pantry.addFood` takes an optional code and teaches it in the same transaction (food always, size only when the household had no answer).
- [x] Barcodes follow their food: merging foods and moving a spelling carry them, deleting the food forgets them, merging households keeps the target's answer.
- [x] **Tests:** units for the food choice; repository tests for teaching, household isolation, the shared answer and every move; API tests with Open Food Facts mocked, the switch off included.

## Comments

- Implementer (2026-12-15, 15811fbe9..4e735a877): `pantry.readBarcode({ code })` answers `PantryBarcodeDto | null` = `{ food: {ingredientId,name,localeNames} | {name} | null, amount, unit }`; a food with an id is added as picked, a bare name as typed, null asks. `addFood`/`add` take an optional `barcode` (not `code`). `config.barcodeLookupEnabled` answers a boolean. Codes are keyed by `barcodeKey` in `@norish/shared/lib/barcode` (check digit; UPC-A and UPC-E become EAN-13; an 8-digit code valid as both EAN-8 and UPC-E reads as EAN-8).
- Decided: a split forgets the food's Barcodes (a code names one food); removing a spelling moves its Barcodes to the heir; a Barcode keeps its food from the unused sweep and the seed's drop; a member leaving changes nothing (Barcodes are the household's). Kept Open Food Facts answers are still read with the lookup off; only new codes stop being asked. The admin switch is part of the Ingredient catalogue section's Save draft.
- Deviation: no live multipack was found (the search page needs an account), so the multipack fixture follows the documented `product_quantity` total. A busy answer is HTTP 429 `{"error":"rate_limited"}`, seen live.
- Review of dd667da02..4e735a877 (Spec: Opus high, Astra 6.3 high; Standards: Haiku; Neon out of quota). To fix: F1 the size a member types when asked is the code's first answer (grill Q34); F2 a limit of 15 Open Food Facts requests a minute per server; F3 amounts below the Pantry's minimum, and a quantity without a unit, are an unknown size; F4 the answer's size is limited while reading; F5 a text naming several foods teaches nothing; F6 saving a pack again under the same food keeps its spelling; F7 a scan that waited on the switch does not ask twice; F8 a v3 answer whose status is a failure is none; F9 no cut of the tag list; F10 a code starting with 0 that reads as EAN-8 and UPC-E is the UPC-E; F11 duplicated loops and number helpers; F12 comments over two lines, unused exports, two names.
- Rejected: a split that first moves a spelling to the food named for it carries the spelling's code (moving a spelling carries it); a "not found" is not kept (spec, "Decided while writing"); the product name is kept in Open Food Facts' answer (spec), only the entry never shows it; a null size taught once stays null (Q34: amounts never teach, and F1 removes the common case); `config.barcodeLookupEnabled` has its readers in tickets 06 and 07.
- Fixer (2026-12-15, F1-F12): input `pantry.addFood`/`add` take `barcode?: { code: string; size?: { amount: number; unit: string | null } }` (size = one pack as typed, sent only where nothing gave one); `pantry.readBarcode({ code })` answers `PantryBarcodeDto | null` = `{ food: { ingredientId, name, localeNames } | { name } | null; amount: number | null; unit: string | null }`, the amount rounded to 3 decimals and at least 0.001, amount and unit both null where unknown.
- Fixer (2026-12-15, G1-G3): an 8-digit code is a UPC-E only where its UPC-A compresses back to it (`04201052` stays an EAN-8); a blank Open Food Facts unit is no unit, so no size; `isInAnyPantry` is now `isKeptByAPerson` and counts a Barcode, so AI keeps, flagged, a food a code teaches (no other guard needed it: the unused sweep already counts Barcodes).
- Re-review (Astra 6.3 high) found G1 (a shop's own EAN-8 keyed as a UPC-E) and G2 (a blank unit); G3 (AI's delete ignores Barcodes) came from the fixer. All fixed in b1f5e5180..ce1db1bef. Exit gates all 0 at ce1db1bef.
