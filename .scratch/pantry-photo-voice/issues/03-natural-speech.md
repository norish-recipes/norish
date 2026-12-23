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
