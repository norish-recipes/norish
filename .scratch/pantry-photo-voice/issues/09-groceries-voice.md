# 09: Speaking to the groceries

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view in Add groceries on both apps, with a "to add" list of Groceries.

**Blocked by:** 07, 08

**Status:** done

- [x] A mic beside the field opens the same view, not a copy of it.
- [x] Rows hold a name and an amount, can be corrected and removed, and are added together as typed Groceries are, offline included on the iPhone.
- [x] No dates and no repeats. Each row has its own Store, filled in from where that grocery went before and changed by tapping it; without one it says Store. The list stays when the speaking view closes.
- [x] The iPhone's microphone permission text covers groceries too.
- [x] New strings in every locale. **Tests:** the shared list; E2E and Maestro.

## Comments

**Implementation (2026-12-24).**

- A row's Store is the one picked by hand, else the open line's of that name, else the one the household last sent that food to. The last comes from a new query, `stores.foodStores`, read as Add opens and kept in the Warm Set, so nothing heard leaves the device before Add. Without a match the row says "Store" and the server's own rule decides on Add, which is looser and may still find one. A household without Stores sees no Store buttons.
- A day said is dropped and its word stays grey. "Every week" makes no repeat; where no AI reads the phrase, those words can stay in the name.
- The list belongs to the Add panel (web) and screen (iPhone), above the views, so it stays when the listening view closes. While it has rows and the field is empty, the typed grocery's Store and Repeat are hidden.
- Deviations: the iPhone's Store picker is the sheet step Groceries already uses, where the canvas draws a menu, and opening it ends the talk. The on-device prompt now names household products too, as the server's does. The listening view's test ids on the iPhone still start with `pantry-`.
- Not proven: the microphone and the changed on-device prompt on a real iPhone, and VoiceOver.

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus with its own differential (no Gemini review: the provider is signed out). Range `9be4c1ef0..cad68855e`. Holds: one listening view, hook and queue per app, shared with the Pantry; 10,500 phrases in 7 languages read identically with dates on; no double adds (the Outbox's operation id); `foodStores` stays inside the household; a hand-picked Store survives later readings; typing while rows wait; no other call carries heard words before Add.

Fix:

- G1 Two rules decide a Store, the app's (`use-groceries-to-add.ts:43-50`, `stores.foodStores`) and the server's (`findBestIngredientStorePreference`, exact then fuzzy), and three faults follow. A prefilled guess is sent as if picked, so saying "milk" moves an open milk line that has no Store (`mergedStoreId = grocery.storeId ?? existing.storeId`), which typing never does. A guessed Store someone has since deleted fails the whole batch after the list was emptied, and parks it in the Outbox. A row that says "Store" can still be filed by the server's fuzzy match ("oil" → toilet paper) while the screen reader says "No store". One rule, the server's: the server answers where it would file each name, the row shows that, and Add sends only a Store picked by hand. `stores.foodStores`, its repository query and its Warm Set entry go. Offline the row shows what an unpicked typed grocery shows.
- G2 A Store picked while adding is not remembered (preferences are written only by an edit or a drag), so next week the row says "Store" again; typed adds have the same gap. A hand-picked Store on Add is remembered, unless the docs or an ADR exclude it on purpose (then report).
- G3 The plain reading makes wrong groceries: "milk every 2 weeks" → 2× "milk every weeks", "two for one cola" → 2× "for one cola", "milk and bread for Friday" → "bread for". A repeat is taken off as the typed field reads it and dropped, its number never becoming the amount; a day goes with its lead-in or both stay; nothing is half-removed.
- G4 A plainly read phrase marks every word green, the dropped day too (`use-phrase-queue.ts:72`). Words dropped from a row are grey.
- G5 `add-grocery-panel.tsx:143-151` leaves a step from an effect; derive it, as the iPhone screen does. `spoken-foods.ts:622-625` is a four-line comment.
- G6 Once each, in the shared package: the told message (`heardFoods` + `partUnread`, the Pantry's copies too) and the save order (typed add, `list.save()`, `listening.saved()`). The row-step branch leaves both Add components; the web's Groceries row uses one row shell with the Pantry's; "no dates" is kept once, not as `undated` and a threaded `dated`. The test file's casts become a typed fixture.
- G7 At 390 a Store's name is cut off beside a short grocery name (`store-selector.tsx:101`).

Left: the web's "Add Grocery" title (older than this ticket); the permission text in English only, as before.

Kept, for Mike's veto: the iPhone's Store picker is the sheet step Groceries already uses, not the canvas's menu, and opening it ends the talk (the words heard stay); the on-device prompt names household products, as the server's does. With G1 a spoken name goes to Norish's own server (never the AI provider) before Add, to ask its Store.

**Fixes, round 1 (2026-12-24).** All seven are fixed; this replaces the first and second points under Implementation.

- A row's Store now comes from the server: `speech.groceryStores` runs the add's own plan as a read (merge with an open line included, no food minted) and the row shows that. Add sends a Store only where one was picked by hand; the rest is the server's to decide, as for a typed grocery. "Store" means the server found none. While it hasn't answered (offline, an older server) the row says what a typed grocery's unpicked Store says, "Auto-detect from history" or "Automatic". `stores.foodStores` is gone.
- The names go to Norish's own server in a POST body, and are neither logged nor persisted.
- Rows leave the list once added or Queued. Each hand-picked Store is its own add, so one that was deleted holds up only its own rows.
- G2: no page or ADR excludes it, so a Store picked while adding is remembered, typed, spoken or repeating. One the server chose is not.
- The plain reading takes a repeat off with the typed field's own detection and drops it, number included. A day goes with a lead-in that marks a date ("until Friday"), else it stays in the name ("bread for Friday"). Words taken off are grey. "Two for one cola" reads as the field reads it.
- Known limit: the read matches a name exactly or by its spelling, while the add may also take a near miss for a known food, so a misheard name can still land in another Store than its row showed.

**Review, round 2 (2026-12-24).** The Spec reviewer at `d6e214306`. Holds: the three Store faults are gone (the Store-less milk line stays put, a guess is never sent, "oil" shows the Store it will get); the query stays in the household, writes nothing and is neither persisted nor queued; a Store the server chose is not remembered; the typed field's own parser takes a repeat off; 3,500 phrases in 7 languages read identically with dates on; the Pantry's speaking and the scanner are unchanged. Fix, after ticket 11's implementer (one writer at a time), then no further re-review; the final pass reads this:

- H1 Rows go as one add per picked Store, and each add remembers its pick before the next is planned: pick Toko for coconut milk, and "milk" in the next add fuzzy-matches it and lands at Toko. Splitting the batch came from my "a deleted Store must not lose the other rows"; it was the wrong cure. One add for all rows, as typed groceries; a picked Store that is gone fails that add, the rows come back and the member is told, as for a typed one.
- H2 Remembering a Store picked on Add (G2) is taken out again. It changed typed adds too and every pick feeds the server's loose fuzzy match. Whether a pick on Add should teach is Mike's to decide.
- H3 Rows stay editable while their Add is out, and the answer then removes the corrected row and closes whatever is open by then. The rows leave the list at the press and come back if the add fails; the close happens only if nothing was opened or said since.
- H4 The read misses near-miss spellings the add accepts ("komkomer" shows "Store" and is filed with cucumber; "breat" can show the wrong one). The read shares that step without writing the spelling. A name the server would split in two shows the unpicked state. The query's names get the length cap a grocery's name has.
- H5 The plain reading still moves a number out of the middle: "melk om de 2 weken" → 2× "melk om de weken". On the Groceries plain path a number is the amount only at the start or the end of a piece; inside the words it stays and the piece is kept as said.

Accepted, for Mike: without any AI, "milk every monday and thursday" gives milk and a row "thursday", "2 for 1 cola" gives 2× "for 1 cola" as typing it does, and phrases such as "eggs twice a week" or "milk for Friday's dinner" stay whole as the name; the view says such rows are read word for word. A shown Store can be stale until the list changes or the window regains focus.

**Fixes, round 2 (2026-12-24).** H1-H5 are fixed; this replaces what round 1 says of one add per Store, remembering a pick, and its known limit.

- H1, H3: all rows go in one add and leave the list at the press. If the add fails they come back in their places, above anything said since, and the app's usual failure toast shows. The view (iPhone with Add multiple off: the sheet) closes once the add is in, and only if nothing was opened, typed or said since. It is the talk's own "saved" step that waits for this now, so Add has one way to end.
- H2: a Store picked on Add is not remembered, typed, spoken or repeating.
- H4: `speech.groceryStores` resolves in a new "plan" mode: near misses count as the add counts them, nothing is written. A name the add splits gets no answer, so its row shows the unpicked state. Create itself has no length cap on a name, so the query takes the 100 characters a "to add" row may have.
- H5: a number inside the words stays in the name, and the piece is kept as said.
- On the web, Add with a part that could not be heard or read keeps the listening view open, with its Try again, where it used to close.

2026-12-24: done after two review rounds. The last fix round (H1-H5) has no review of its own; the final pass reads the add path. All six gates exit 0 at `6aa1a3cd4` (independent run, served from the cache of the same tree). Not checked: a real iPhone and VoiceOver.
