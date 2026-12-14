# 11: A comma separates foods in the Pantry's add field

**What to build:** "2 bread, milk 18-12-2026" typed into the Pantry adds bread and milk, each with the amount and date, as "2 bread and milk 18-12-2026" does. Mike, 2026-12-14: "Comma should split when manually added indeed." See the spec, "Reading the text".

**Blocked by:** 05

**Status:** done

- [x] In the Pantry's typed add (`addToPantry` in `packages/shared-server/src/ingredients/pantry.ts`), a comma outside brackets separates foods as a joining "and" does. A later piece that is no known food is still a food of its own ("bread, quinoa flakes"), not preparation.
- [x] Each food gets the amount, unit and Expiry Date, all or none, as the "and" form does.
- [x] A text the household's catalogue knows whole, comma included, stays one food. Empty pieces and pieces on the junk pile add nothing.
- [x] Recipe lines, grocery lines and every other caller of the resolver read a comma as before: this is the Pantry's typed add only.
- [x] A decimal comma is unaffected: the amount is read off the text before the name reaches the server ("1,5 kg flour").
- [x] What the screen shows before the server answers is no worse than for "bread and milk" today.
- [x] **Tests:** the split and each exception above in `packages/shared-server/__tests__/ingredients/`, and a recipe line with a comma that still reads as it did.

## Comments

- `addToPantry` cuts at commas (`typedList`, `listedFoods`) before the resolver's `typedParts`. A picked recipe-line chip also went through `addToPantry`; it now goes through the inner `addTexts`, so its comma still starts the preparation.
- A joining word after a comma is dropped ("bread, milk, and eggs"), a comma between two digits never cuts ("melk 1,5%"), and a food named twice is added once. The first piece that names a food takes the client's id.
- "onions, diced" typed in the Pantry is now two foods, onions and diced, as the ticket asks, unless "diced" is on the junk pile.
- Client: a name is matched only up to a comma, so "bread, milk" counted as bread: add was disabled with bread at home, and the amount showed on bread alone. The unsynced entry is now named "bread & milk" (`unsyncedPantryName`), which behaves as the "and" text does. The server still gets the text as typed.
- Docs and the release note are left to ticket 09; E2E to the run's end.
- Review round: a comma splits only where the add asks for it (`splitCommas`, sent by the Pantry's field and stored with a queued add). An edited recipe line, an older queued add and the 0.28 app keep "onions, diced" one food.
- `commaFoods` (shared) and `readCommaFoods` (resolver) replace `listedFoods` and `typedList`. A joining word is dropped only before the last food, unless the catalogue knows that food as written; "bread, and milk, eggs" therefore keeps "and milk".
- A text the household knows whole now wins though a piece of it is on the junk pile. Recipe lines keep `laterPieces`, as a later piece there may be preparation.
- A text known whole stays one food only where the known spelling has the same commas: a known "coconut milk" no longer keeps "coconut, milk" together.
- Second review round: the unsynced entry joins its foods with the reader's own word ("bread and milk", "brood en melk"), not "&", which a fold drops: "coconut, milk" counted as the coconut milk at home.
- `foodNamedAsTyped` names no food for a comma list, so the iPhone's add sends "bread, milk" as typed while "bread" is still the match shown. The web add never had this: it always sends the text, and a match only on its own button.
- `readCommaFoods` looks pieces up with their decimal commas kept, so a known "I Love Milk 1,5%" keeps its "I" at the end of a list.
- Third review round: `readCommas` (`spelling-keys.ts`) alone decides one food or a list, given what its caller knows: the server the catalogue, a screen (`readTypedFoods`) the kept and found foods. `typed-pantry-texts.ts` is the table both sides are tested against.
- A list is never matched by its joined name any more: "chicken and diced" read as the chicken at home, which disabled Add and put the amount on the chicken. "chicken, diced" the catalogue knows is picked on the iPhone, and sent as typed but shown as that food on the web.
- A known food named "chicken, diced" is no longer taken for "chicken". A text only the server can read ("bread, I Love Milk 1,5%") keeps Add enabled, and its entry is replaced by the server's.
- Gatekeeper, 2026-12-14: range `f1967efaf..cd8a088ed`. Reviews: Standards (Haiku) 5 findings, Spec (Astra) 4, two Astra re-reviews 3 and 1, the fixer 1. All 14 fixed, none rejected, none asked. The last round ran on Opus high after two rounds each left a new client edge; it was not re-reviewed on its own and is covered by the final cross-model review.
- Left as is: two displays that last until the server answers ("bread, I Love Milk 1,5%" shows as "bread and Love Milk 1.5%"; "2 chicken" typed while a "chicken, diced" list is unsynced adds its amount to that entry).
