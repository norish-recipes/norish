# 03: The Completion match rule

**What to build:** One pure function in `packages/shared` that every field uses: given the typed text and ordered candidates, it returns up to three Completions and the ghost text. See the spec, "Matching".

**Blocked by:** none

**Status:** done

- [x] **Tiers:** word start; one slip from a word start (from 5 letters, never the first, reusing `packages/shared/src/lib/name-slips.ts`); inside a word (from 3 letters). Higher tiers first, top three offered, candidate order kept within a tier.
- [x] **Ghost text:** the best word-start Completion; where one continues another, the shorter one.
- [x] **Fill text:** typed characters keep their casing, the rest is the candidate's from the matched word on.
- [x] **Duplicates:** candidates whose folded text is the same are offered once.
- [x] **Tests:** "tikka m", "masala", "chikcen", "ikka", "oli" (olive oil before broccoli), "tik" with "tikka" and "tikka masala", typed casing kept, nothing under the letter minimums.

## Comments

- `completionsFor(typed, candidates)` in `lib/completions.ts` returns `{ offered, ghost }`; a `Completion` is `{ text, fill }`. No typed text is returned: the caller holds what it passed and compares that.
- `rankCompletions(typed, candidates)` is the ranking beneath it: every match in rule order, uncapped and unmerged, each with its `position` in the input (ticket 07 orders its typed rows through it). `completionsFor` is that ranking with equal fills offered once, capped at three, plus the ghost text.
- Empty or blank typed text offers nothing. A candidate whose fold equals the typed fold is left out. Typed text spanning words matches across word boundaries; the minimums count letters and digits only. Diacritics and punctuation fold away; `text` and `fill` come back NFC.
- `fill`: a word-start fill is the typed text as typed (casing, spaces, diacritics) plus a suffix, or the match is not a word-start Completion. A trailing space finishes the word: "tik " matches nothing, "tikka " matches "tikka masala" ("tikka masala"), "Tikka-masala" ("tikka masala") and "Tikka (masala)" ("tikka (masala)") but not "Tikkas", and a finished text matches word starts only (no slip, no inside). Double spaces stay as typed; a typed space stands for one separator character of the candidate (a hyphen too), and a candidate separator run longer than the typed one inside the text is no word-start match ("tikka m" does not match "Tikka (masala)"). A decomposed accent, a final sigma and astral characters count as their composed, folded and single-letter selves. Where the matched word would add nothing ("masala"), the whole candidate fills and is never ghost text. A slip or inside match fills the candidate from the matched word on.
- Ghost text is only chosen among the offered (top three) word-start Completions that continue the typed text, so it is always in the list and always starts with what is in the field; null when there is none.

## Review round 1

1. Fixed in fb82628e3.
2. Fixed in fb82628e3.
3. Fixed in fb82628e3.
4. Fixed in ed1bce175.
5. Fixed in fb82628e3 (the `index` is gone; `position` has a reader).
6. Fixed in ed79990f1 (`wordSpans` in `fold-name.ts`, used by `foldName` and completions; the fold at offset 0 is reused).
7. Fixed in fb82628e3 (`start` for a candidate offset, `foldIndex` and `wordFoldIndex` for fold positions).
8. Tests added with each fix: fb82628e3 and ed1bce175 (`ghost.fill.startsWith(typed)` as a property over the inputs).

## Review round 2

1. Fixed in 3e76c593c.
2. Fixed in 3e76c593c.
3. Fixed in 3e76c593c.
4. Fixed in 3e76c593c (`mayBeASlip` in `name-slips.ts` counts code points too).

### Gatekeeper

- Not fixed, by decision: cost per keystroke on very large lists (fine at a household's hundreds); "strass" not finding "Straße" (the fold is shared with `name-slips.ts`); the slip tier offering "Pastry" for "pasta" (the spec's literal rule).
- Round 2 had no third review; each fix carries the reviewer's input as a test and the whole-branch review reads the file again. Exit gate green at f5f563402.
