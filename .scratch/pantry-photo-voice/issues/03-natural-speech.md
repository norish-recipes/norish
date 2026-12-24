# 03: Natural speech becomes the right foods

**What to build:** the shared reading of a phrase copes with how people talk. See the spec, "One reading of a phrase".

**Blocked by:** none

**Status:** ready-for-agent

- [x] `checkSpokenFoods` keeps every food it finds in the phrase and returns the words left over. Amounts and dates still come only from code, and a food not said is still dropped.
- [x] Hesitations are dropped per language, from the words shown and from the rows, also in the plain reading.
- [x] The three failing phrases in the spec give the right rows on the iPhone; today's phrases that read well still do.
- [x] **Tests:** the units listed in the spec.

## Comments

- `checkSpokenFoods` returns `{ rows, words: [{ word, used }] }` in phrase order, so 07 and 08 can colour words in place. With no rows the iPhone keeps the plain ones.
- A found food no longer fails: what code can't read stays unused (partial names like "coco" in "leche de coco" now stand), and a food the model misses loses its plain row.
- "no wait" works where the model names another food; an amount-only correction ("two, no wait, three eggs") is not read. Checked with a faked model, not on an iPhone.

**Review, round 1 (2026-12-23/24).** Standards on Haiku and Spec on Opus with its own differential (about 200 phrases, old against new); Neon was unavailable, so there was no cross-family check. Dispositions:

- S1 fix: a date read from half its words ("milk until Friday next week" gave this Friday).
- S2 fix: an amount read from half its words ("half a dozen eggs" gave 1 dozen, "twenty four eggs" gave 4).
- S3a fix: overlapping names placed out of order lose the longer food ("coconut milk and milk").
- S3b fix for spelling ("semi-skimmed" against "semi skimmed"); reject for another word form ("brood" against "broden"): the spec drops a food not said, and its words show as unused.
- S4 fix: "two eggs, no wait, three eggs" kept 2.
- S5 fix: a hesitation between commas split an amount or date from its food.
- S6 fix: the search made a 100-word phrase 18 times slower.
- S7 fix: German lacks "uh" and "uhm".
- T1 fix: the same reading computed twice. T2 fix: hesitations stripped at three layers. T4 fix: names `one` and `words`. T5 fix: `rowsOf` twice in tests. T6 fix: "hm hmm mmm" in every entry. T7 fix: `checkSpokenFoods` does five jobs in one loop.
- T3 reject: `words` is what the ticket asks for ("returns the words left over") and 07 and 08 read it.
- T8 verify: the fallback row may be named for words other than the model's food.
- Release note and docs: ticket 13.

**Rework after round 1 (2026-12-24).**

- Each food's words are fixed once from where the names sit and read once. The amount is the whole run of number, unit and container words beside the name; if the reading leaves one over, or a day word or a corrected number touches it, there is no amount. Any word straight after a date cancels it, so "milk until Friday please" has no date. A pause, an "and" or the next food ends it.
- A comma beside a hesitation goes with it: "two, uh, eggs" is 2 eggs, and "milk, uh, bread" is one plain row, "milk bread". A full stop stays.
- `withoutHesitations` runs once, where a phrase is heard; `readSpokenPhrase` and `checkSpokenFoods` expect cleaned text, so 07 and 08 clean it first. The same food said again after a correction ("no wait") replaces the first.

**Review, round 2 (2026-12-24).** Opus Spec with its own differential (about 270 phrases by hand, 1,027 generated). Dispositions, all fix:

- R1: German "ein" is placed as "Eier" and "bis" as "Bier", because names match loosely and are searched from the first word. Exact words only.
- R2: half-read numbers still show ("one point five litres" gives 5 l, "twee à drie uien" 3, "four times two eggs" 2).
- R3: a number after the food doesn't cancel ("two eggs or three", "two eggs, no wait, make that three", "kaas 48 plus").
- R4: a date survives a second day ("milk until Friday, or Saturday").
- R5: unit words are cut from a name the model gave whole ("two cup noodles").
- R6: dropping both commas around a hesitation moves amounts ("milk 2 litres, uh, eggs" gives eggs 2 l). This reverses round 1's call: the hesitation takes one comma, and an amount with no food in its stretch goes to the next food.
- R7: "a pint of half and half" lost its pint: a name's own words counted as evidence.
- R8: Italian `dici…` matches "diciamo".
- R9: four code paths no test needs (name trimming, `lastPlace` recursion, the `foodsIn` filter, multi-word units): a test or delete.

One rule replaces the word-by-word guards for R2-R4: an unused number or day word anywhere between a food and the next food cancels that food's amount or date.

**Fix round 2 (2026-12-24).**

- One rule for amounts and dates: a number left over between a food and the ones beside it cancels both, a day word its date. An amount is read with a stand-in for the food, so the model's name stays as said, "two eggs" too. Deleted: loose name matching, `RANGE_TO`, name trimming and splitting, the repeated-correction recursion, multi-word unit matching (the reader does it) and the plain "touched" checks. Any word straight after a day still cancels it.
- Names need their exact words ("egg" no longer finds "eggs"); only a French or Italian "d'" or "l'" is ignored. "two, no wait, three eggs" and digits in "2 or 3 onions" now give no amount.
- Beside a hesitation one pause always stays. An amount alone goes to the next food only at the start of a phrase: in "milk, 2 litres, eggs" it may be the milk's, so neither food gets it.
- Follow-up: a name not found by its exact words may match in its other number ("egg" finds "eggs"), never on a number, unit, day word or the like; and "two, no wait, three eggs" is 3 again, the amount taken back cancelling nothing. This replaces the two calls above.

**Review, round 3 (2026-12-24).** Opus Spec, its own differential (about 220 phrases by hand, 2,453 generated). Third round with wrong rows, so the gatekeeper cut the design back instead of adding guards, and moved the fix to Opus high:

- Q1 (a short exact name takes a word of a longer name said in the plural), Q2 (a unit word that is also a food is placed on the unit) and Q4 ("roll" for "rolls" lost) are all phrases the code before the ticket read right. Fix by construction: the pre-ticket check runs first, unchanged, and where it accepts, its rows stand. The tolerant reading only runs where it rejects.
- Q3 fix: `sameFood` lands on "buy", "but", "uit" for "bun" and "ui". A loose match also needs one word to begin with the other, and a loose match that fits two words places nothing.
- Q5 fix for "grade A eggs" (an article is 1 only before a unit or container) and "gate 5, milk" (an amount crosses a pause only when its stretch holds nothing else). Reject for "size 10 eggs" and "omega 3 eggs": the same shape as the spec's "ook twee broden", and no rule tells them apart without a word list.
- Q6 fix: a date stands only when no unused word follows it before the next food or the end; a pause no longer ends that.
- Q7 fix: "l'eau" keeps its article in the row's name.

**Fix round 3 (2026-12-24).**

- Tier 1 is the pre-ticket check on the pre-ticket reading of a piece, so what it read wrong is back too: "2 or 3 onions" is 3, "leche del lunes" gets a date, and a model naming "two" gets that row. With a word left over none of these happens.
- Tier 2 as decided. Loose names use the spoken language's own endings, and the same word said twice still fits after a correction.
- Also without an amount in tier 2: a food said twice, one corrected to no food ("no wait, none"), and a unit amount between two foods with no pause ("milk 2 litres eggs").

**Review, round 4 (2026-12-24).** Opus Spec at 972930dbf, its own generator (51,000 phrases in 12 locales, 11,402 accepted by the pre-ticket code: all read the same) and 847 phrases by hand with a leftover word. Tier 1 is proven; three findings in tier 2:

- P1 fix: a name lands on two short neighbours joined together ("wat er" for "water", "so up" for "soup"). Delete the joining: a name matches whole words only.
- P2 reject: "so 2-3 eggs" gives 3. Tier 1 and the typed field read "2-3" as 3 too, so this is the app's reading of a range.
- P3 fix: the day of buying becomes the Expiry Date ("I bought milk today"). A day without a lead-in stands only when no unused word comes before the food.

The gatekeeper stops reviewing this parser here: P1 is a deletion and P3 only cancels, the fixer re-runs every reviewer's phrases, and the whole-branch review reads it once more.

**Fix round 4 (2026-12-24).** P1 and P3 as decided, with P3 wider: words left over anywhere before a food cancel a day without a lead-in, not only those in its span, so "I bought milk and eggs today" dates neither.
