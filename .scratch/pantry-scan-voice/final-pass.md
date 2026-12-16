# Final pass

Whole branch `dd667da02..c5fe1063e`, reviewed 2026-12-16 by Claude Opus (Standards, Spec) and Astra 6.3 (attack). Baseline at `dd667da02`: every gate exit 0.

## To fix

- A1 The answer check drops words: "chicken breast" as chicken, "semi skimmed milk" as milk, "milk and bread until Friday" as milk, "milk two litres" as a name, dates years away; "leite até sexta" loses its day.
- A2 A model error's log holds the words said.
- B1 One row can be saved as several foods ("Fish and chips", "macaroni and cheese"), each with the whole amount, and a scanned one teaches nothing.
- B2 Icons asked for spoken foods before Save tell the server what was said.
- B3 A row opened through its tile isn't protected from its phrase's answer; an edit of a row that is gone says it worked.
- B4 A refused food stays in the offline stock when the connection drops between two sends of one Save.
- B5 The words heard stay on screen after a household switch once the talk has ended.
- B6 Two scans of a huge pack before its answer leave a saveable 2 without a unit.
- B7 Scanning stays stopped when a row's step doesn't open.
- B8 The Add sheet copies its whole state into a store on every render; pending requests are kept beside it.
- B9 Comments over two lines, unused exports, the step a row opens and the shown icons written in both apps, `useSpeechLocales`, `foodIcons` and the speech level in the wrong place, the household rule rebuilt in a mock.
- B10 Spanish "e" joins foods in typed and recipe text too, which no ticket asked for.
- B11 The docs say "your household has not scanned before"; the server keeps answers for all households.
- B12 Formatting of three files. The Valkey container that once missed its 30 s.

## Rejected

- The camera staying mounted under a step: it takes an iOS media reset in exactly that moment, and ends as the step closes; unmounting would flash black after every step.
- The Maestro flow checking the AI switch only where it shows: a simulator has the model only if its Mac has; unit tests cover both.

## For Mike

- Open Food Facts lists a product's ingredients, so the spec's rule calls 100% peanut butter "peanut" and passata "tomato". Mike, 2026-12-16: strange, but leave it.

## Decision

Days are read by the plain reading, with each language's words for "best before"; the model only tells foods apart. Dates then work on every iPhone, and no date or amount of the model's is used.

## Round A

2210de909 to 1456f5030: A1, A2, B12's formatting, the decision. Real model, 18 phrases twice, switch on and off: no wrong rows. `spoken-pantry.ts` 643 to 438 lines, the check 104 lines of its own. Days are read in en, nl, de, fr, es, it, pt, da, no, sv; in pl, cs, ru, uk, bg and ar after "until" only; in fi and ko the words stay in the name.
Left for round B: B13 "Friday the 24th" where that isn't a Friday soon is dated nine months ahead.

## Review of round A

Astra 6.3 high, over 300 phrases. To fix in round C: C1 the cut takes the first date that reads, not the whole one ("December 24 2027 eggs"); C2 any word before "of" counts as a container ("leche de coco"); C3 "until January 2 and bread" doesn't split; C4 a comma inside a date; C5 "milk next Friday" dated; C6 "carne de segunda"; C7 "til og med", "till och med"; C8 "02 January" and Arabic digits; C9 the docs line on Polish and the others leaves out the lead-in; C10 two Danish strings.

## Round B

a1f73eb17 to 03d3ee382: B1 to B13. B14 needed nothing: the label shows once the talk has stopped. B12's cause: testcontainers waits a fixed 30 s for ports to bind; the start is now tried again on that error only. A name changed only where the member confirmed it: one row is one food.

## Review of round B

Astra 6.3 high. To fix in round D: D1 a spoken row's step and its Change still ask the server for icons; D2 a tap on a row of the household just left, and its open step, carry its food into the next one; D3 a refusal subtracts from a stock that other adds or a housemate changed meanwhile; D4 the scanner can still save through a closed sheet; D5 a refused step leaves the camera off; D6 "coconut, milk" as one food shows offline as "coconut and milk"; D7 a test hook shorter than its three starts; D8 two exports nobody imports.

## Round C

de40560dc, fa3eb8259, f51361acb: C1 to C10, and 100 phrases more without a wrong row. Left as it is: "milk until Friday 25 eggs" without a pause dates the milk the 25th, as it reads both ways.

## Round D

d90a9e10f to 593689200: D1 to D8. A refused Pantry write now shows the rows before it with the later waiting writes made again on them, which took the place of matching ids and versions.

## Review of rounds C and D

Astra 6.3 high. To fix in round E: E1 a tile of the household just left, tapped before the screen drew the new one; E2 a refused or stale save doesn't go back to the rows before it; E3 tracked writes stay behind when the mutation cache is cleared; E4 "cream until December 28, 2027 and butter"; E5 "houdbaar tot en met", Persian digits before a percent sign.

Rejected:
- The image of a food's icon being fetched again for a spoken row when the phone has dropped it: it takes an evicted image, and it is the request the Pantry's own page makes for the same food.
- A housemate's change that lands between a refused add and a later one still Queued shows without the Queued one until it is sent: it takes a refusal, a lost connection and an event in that order, nothing is lost, and the reread after Replay is right.

## The whole suite

At 593689200: every gate exit 0; browser suite 405 in four shards and 12 under a base path, none failed or flaky.

## Round E and the last run

05f3cb9a6 to 700dae7e5: E1 to E5. At 700dae7e5 every gate exits 0, also in `apps/docs`; browser: offline 32, realtime 22, pantry 26; iPhone Release build and ten Maestro flows, all first time. The other browser files last ran at 593689200; round E changed only the Pantry's hooks and the spoken reading.
