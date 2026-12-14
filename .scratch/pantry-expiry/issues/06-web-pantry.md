# 06: The new Pantry on web

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks from ticket 01 on desktop and phone width.

**Blocked by:** 01, 03, 04, 05

**Status:** done

- [x] The list, in the spec's order, with every state. The order is a shared helper both apps use.
- [x] The opened food, with everything ticket 01 drew on it, and adding with the fields below the text.
- [x] The lines under "In your pantry" in Add to groceries show the amounts and dates.
- [x] The skeleton, the empty Pantry and "From your recipes" fit the new design.
- [x] A recipe ranked up for expiring food says why on its Library card (board `WebLibrary`).
- [x] Works offline. An expired state isn't only a colour, and everything is reachable by keyboard.
- [x] New strings in every locale.
- [x] **Tests:** component tests and the E2E from the spec's "Testing Decisions".

## Comments

- 2026-12-14: the picks are in ticket 01's Comments and on the canvas's sticky note. The entry's button reads "Used". Build from the canvas as published on 2026-12-14.
- 2026-12-14 (built): Restock (card or panel) opens the entry form filled with the last amount and unit, and its confirm adds at once. The Add panel closes after an add; "From your recipes" inside it keeps it open.
- Deviations: Amount and Unit share a row with the date below at every width (the Panel is narrow); counts use the app's formatter ("6×"). The Library card reads "Expires tomorrow: Chicken", which works for plurals in every locale.
- A date typed offline is covered, but a just-added offline entry opens nothing until it syncs, so E2E throws away a synced expired entry offline. Nothing left undone on web.
- Gatekeeper, 2026-12-14, review of `36a749950..5a3266c7f`: Standards (Haiku), Spec (Astra), and a look at every state in a browser against the boards (Sonnet). 25 findings to fix, in the fix brief: a draft edit that takes a housemate's newer version, two edits in one Save folding into one, Restock adding before Save, a food added offline that cannot be opened, the last amount lost when used up and put on the list in one Save, a Library reason that can vanish or lose the food's name at phone width, the opened food not taking keyboard focus, run-out card buttons without a surface, a weaker "Expired", the phone's Add pill over the page's end, units spelled out, plus the standards items (comments, raw SQL, code the iPhone needs kept in the web app, missing component tests, duplications).
- Rejected: "From your recipes" inside Add differs from `IosAddEmpty` (it is the web's existing component, reused as is). Moved to ticket 07: the iPhone still lists per entry instead of using the shared order.
- Kept from the build: Amount and Unit on one row with the date below; counts as "6×"; the Library card's colon wording ("Expires tomorrow: Chicken"), which Mike has been told about.
- 2026-12-14 (fix round): each held change keeps the version it was made on, for edits, Used and Thrown away alike; edits in one Save are ordered so each ends where it was put. Restock's form says "Done" and waits for Save like the rest. A food added offline opens, and can be edited and used up, before it syncs.
- The server sends the entry that ranked a recipe (`pantryExpiring`: name, names by language, date), so the card no longer looks it up. The ranking SQL is back to what it was before this spec's card reason; the entry is picked in TypeScript with the pantry's own rules. On a long name the card's photo gives up some height.
- For ticket 07: `createPantryStockText` (`@norish/shared/lib/pantry-stock-text`) writes every date and amount for both apps, with mid-line forms under `groceries.pantry.inLine`; `usePantryFoodDraft` now holds `restock`, and `setUsed` takes the entry. The iPhone's own `pickedFood` and servings parse are untouched.
- Not changed: "grams" spelled out. The pantry already uses the grocery list's formatter; the word follows the Device Preference `unitStyle`, which defaults to "written" on both.
- Opening a Panel now moves focus into it and back to its opener on close. This is in the shared Panel, so every panel gains it.
- 2026-12-14 (second fix round): an entry's edit never carries another's stock. Entries move in an order where nothing folds midway. Two trading places cannot be ordered, so one steps aside to an unused date in 2000 and then moves on. Ceiling: a Save cut off between those writes leaves it on that date until someone changes it; an all-or-nothing save of one food on the server would remove that.
- An entry keeps the version it had when first changed in the draft, through Undo and Used too. Remove still goes by the entries as they are at Save.
- An unsynced text with a word that joins foods ("bread and milk", "cream of tartar") opens nothing until it is resolved; only the server knows whether it is one food. For ticket 07: `mayBeSeveralFoods` (`@norish/shared/lib/pantry`).
- A closed panel whose opener is gone focuses the list item it was in, else the page's main. The Library's ranking and its reason are now read on one snapshot (`withSnapshot`).
- Gatekeeper, 2026-12-14: two fix rounds on the panel's Save each left new holes, all from sending one Save as several writes (ordering, a parked date for a swap, versions guessed for later steps). Decided: one server procedure saves a food's whole draft, all or none, and the ordering and parking code goes. Escalated to Opus high. Mike was asked twice and had not answered; it is his to veto. Also open from the last re-review: a version kept after a complete Undo, and an unsynced several-foods text grouped with a synced food of the same joined name.
- 2026-12-14 (one save): `pantry.saveFood` takes a food's whole draft (entries edited or used, each at the version first changed at, a restock under a client id, a removal) and applies all of it or none, in one transaction under the Pantry's locks. `foldPantrySave` (`@norish/shared/lib/pantry`) folds the result as a whole, for the server and the optimistic client. One Save is one Outbox entry.
- Deleted: `pantry.edit`, `pantry.markUsedUp`, their repository functions and hooks, and the code that ordered steps, parked dates and guessed versions. `pantry.remove` is back to `{ id }`: the 0.28 app sends it, and so do the seed script and E2E.
- Any entry changed or gone since refuses the whole Save. Two exceptions: an entry already run out counts as used, and a restock adds to what a housemate restocked meanwhile.
- An entry changed back leaves the draft, and its version with it. An unsynced text that may name several foods joins no other food.
- For ticket 07: `usePantryFoodDraft` needs all the food's `entries` (the iPhone's food screen passes them now); `mayBeSeveralFoods` takes one entry.
- Left: "Add to groceries" from the same Save is the groceries' own write, so it goes through even where the Pantry's is refused.
- 2026-12-14 (save findings): `groupPantryEntries` (`@norish/shared/lib/pantry`) is the one grouping, for the list, the panel and the save. A save is refused whole where its entries belong to two foods, a restock id is an entry at home, or an entry was used and edited after it ran out.
- A removal carries the versions seen when Remove was pressed, and one whose entries are all gone is now refused too: the server cannot tell "removed" from "folded into another entry". So of two members removing the same food, the second is told it changed elsewhere.
- Replaces "Left" above: "Add to groceries" goes after the Pantry's save, live and Queued, and not at all where the save is refused before it is sent. It still goes out where the server refuses the save.
- For ticket 07: `savePantryFood` answers false where it was refused before sending; `lastUsedUp` is the one rule for "the amount it last had"; `put` from `usePutOnTheList` already follows the Pantry's writes.
- 2026-12-14 (order and grouping): a typed add, the field's `canAdd` and `foodNamedAsTyped` now ask `groupPantryEntries` too, through `readTypedFoods`. A text known whole by its name carries that Ingredient at once. Ceiling: two texts with a note ("olie om te bakken", "olie voor salade") are one food on screen only while "olie" itself is listed.
- A grocery put on the list from the Pantry goes in order with the other grocery writes, and waits in its turn for the Pantry writes made before it, at most 20 s for each and 20 s more. A write to a grocery whose creation is still Queued is Queued behind it (`afterCreates` in the Outbox link), whatever made the grocery. Cost: other grocery writes wait behind it too while the Pantry's stalls.
- A save names at most 1000 entries (`PANTRY_SAVE_ENTRIES_MAX`); the client refuses more before showing it, as it does a stale one.
- For ticket 07: `foodNamedAsTyped` takes foods with an `id`, as the catalogue gives them; the iPhone's add sheet needs no change.
- Gatekeeper, 2026-12-14, closing: the one save was reviewed on `e1ce265f7..889a68910` by Standards (Haiku) and Spec twice (Astra high, Opus high): 12 findings fixed. Rejected: Queued `pantry.edit`, `markUsedUp` and removals with `seen` from older builds (no tag ever had them), and `pantry.remove` as dead surface (the 0.28 app calls it). The re-review (Astra) found 4: 3 fixed, 1 rejected (a save naming a food by an entry a housemate used up, whose changed entries are as seen, is rightly accepted).
- The last fix round (`fa7b84953..dcf5e9385`) had no review of its own; the final whole-branch and cross-model reviews cover it. Exit gate on `dcf5e9385` by a separate verifier: `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build` all exit 0. The whole E2E suite runs once in the final pass.
