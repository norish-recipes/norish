# 03: The Completion match rule

**What to build:** One pure function in `packages/shared` that every field uses: given the typed text and ordered candidates, it returns up to three Completions and the ghost text. See the spec, "Matching".

**Blocked by:** none

**Status:** ready-for-agent

- [x] **Tiers:** word start; one slip from a word start (from 5 letters, never the first, reusing `packages/shared/src/lib/name-slips.ts`); inside a word (from 3 letters). Higher tiers first, top three offered, candidate order kept within a tier.
- [x] **Ghost text:** the best word-start Completion; where one continues another, the shorter one.
- [x] **Fill text:** typed characters keep their casing, the rest is the candidate's from the matched word on.
- [x] **Duplicates:** candidates whose folded text is the same are offered once.
- [x] **Tests:** "tikka m", "masala", "chikcen", "ikka", "oli" (olive oil before broccoli), "tik" with "tikka" and "tikka masala", typed casing kept, nothing under the letter minimums.

## Comments

- `completionsFor(typed, candidates)` in `lib/completions.ts` returns `{ offered, ghost }`; a `Completion` is `{ text, fill }`. No typed text is returned: the caller holds what it passed and compares that.
- Empty or blank typed text offers nothing. A candidate whose fold equals the typed fold is left out (nothing to complete); trailing space is folded away, so "tikka " behaves as "tikka" and fills "tikka masala". Typed text spanning words matches across word boundaries; the minimums count folded letters. Diacritics and punctuation fold away; `text` and `fill` come back NFC.
- `fill`: tier 1 is the typed text plus the candidate's rest; a slip or inside match fills the candidate from the matched word on, as written (the typed letters are not a prefix there). "masala" fills "masala", so it has no ghost text.
- Ghost text is only chosen among the offered (top three) word-start Completions, so it is always in the list; null when no word-start fill is longer than the typed text.
