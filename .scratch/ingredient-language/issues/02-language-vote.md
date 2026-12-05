# 02: A recipe's own numbers decide its decimal mark

**What to build:** `parseIngredientLines` finds a list's decimal mark from its amounts and reads the other mark before three digits as a thousands mark. See the spec, "Solution" and "Implementation Decisions". The language vote built first under this ticket comes out.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] **Take out the language vote:** commits 6054d5e55, 9d401f032, cf9a83a3f, 42f334dc7, 497700418, 8aabd4830 and eb470729d are reverted. Nothing of the vote, the hint, the spelling table or the per-language range words is left.
- [x] **The mark:** `parseIngredientLines(lines, units)` looks at the lines' leading amounts. A comma or dot followed by one or two digits, or after a lone zero, shows the decimal mark. One amount is enough. Both marks shown, or none, is no mark.
- [x] **Thousands:** with a mark, the other mark before exactly three digits is a thousands mark, for every unit and for no unit. A dot counts only when its three digits end in 0. Without a mark, today's rule stays.
- [x] **Ranges:** one rule with and without a mark. Read both ends plainly and with the thousands marks. Only one reading ascending: that one. Both ascending: the thousands reading only when every end has a thousands mark. Neither: not a range, and no amount is dropped from the text.
- [x] **The editor:** the mark comes from rows the user typed or pasted, never from rows the editor wrote. `parseIngredientLine` takes it as an optional argument. The row cache is keyed by it.
- [x] **A kept multiplier sign doesn't break a range:** "2-3× M Eier" and "2-3 × x2" are 2 to 3 with the sign in the name.
- [x] **Untouched:** `parseGroceryLine`, `parseEditedGroceryLine`, `fromOlderRelease`, the 0.28 upgrade and the Norish archive import. A test fails if `fromOlderRelease` is given a mark.
- [x] **Tidy:** the two grocery routers share one helper for parsing an edited grocery.
- [x] **Tests:** generated lists and their rules in the ticket-01 generator; golden lines for the user stories and the range rule; the ticket-01 snapshot unchanged; a web E2E for a pasted German list.

## Comments

- Gatekeeper, 2026-12-05: the language vote (eccb04465 and the seven commits above) passed its gates and was rejected in review. Neon's own comparison: French "c. à s." lists voted English, Dutch lists German, German "Pkt." lists Finnish, and a wrong winner misread amounts by 1000. Opus: the editor's vote followed the reader's unit names, the app-language hint broke Dutch text for users on English, and five import tests were rewritten to compare the parse with itself. The spec was rewritten the same day; this ticket is its replacement.
- Implementer, 2026-12-05: a falling range ("2-1 EL Öl", "2 or 1 g Mehl") now keeps "-1 EL Öl" in the name where the parser used to drop the upper amount; the two #768 goldens that pinned the drop were changed. Where the parser already kept the words, today's reading stays. With a mark, the lower amount of such a line reads with it ("1.250–½ cups" is 1250).
- Evidence: a number with an integer part only (".5" is no evidence), whole ("1.5.2", "1,5,2" are none), and never before "/" or ":". A slash range ("1/1,000") gets no thousands. `parseIngredientLine` with no mark reads with no mark; only `parseIngredientLines` finds one.
- The editor re-reads every typed row with the typed rows' mark on each change, as it already re-parses typed rows on every emit; seeded rows return their stored line.
- Left out: the Mealie import reads its unstructured rows one at a time and gets no mark; the E2E fills the editor rows rather than one multi-line paste, because a row keeps only its first line.
