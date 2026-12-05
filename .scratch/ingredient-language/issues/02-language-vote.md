# 02: A recipe's own numbers decide its decimal mark

**What to build:** `parseIngredientLines` finds a comma-decimal list from its amounts and reads a dot before three digits as a thousands mark there. See the spec, "Solution" and "Implementation Decisions". The language vote built first under this ticket comes out.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] **Take out the language vote:** commits 6054d5e55, 9d401f032, cf9a83a3f, 42f334dc7, 497700418, 8aabd4830 and eb470729d are reverted. Nothing of the vote, the hint, the spelling table or the per-language range words is left.
- [ ] **The mark:** `parseIngredientLines(lines, units)` looks at the lines' leading amounts. A list that shows a comma decimal (a comma followed by one or two digits, or after a lone zero) and no dot decimal is a comma-decimal list. One amount is enough. A number inside a name, a heading or parentheses shows nothing.
- [ ] **In a comma-decimal list:** a dot before exactly three digits ending in 0 is a thousands mark, for every unit and for no unit; a comma before three digits is a decimal. Every other list reads as today.
- [x] **Ranges:** one rule in every list. Read both ends plainly and with the thousands marks. Only one reading ascending: that one. Both ascending: the thousands reading only when every end has a thousands mark. Falling or equal: one amount, as before.
- [ ] **The editor and the single-line entries are unchanged:** `parseIngredientLine` takes no mark, and the editor's row parse and cache are as they were before this ticket.
- [x] **A kept multiplier sign doesn't break a range:** "2-3× M Eier" and "2-3 × x2" are 2 to 3 with the sign in the name.
- [ ] **The sign stays only before a digit, a range or a lone capital letter:** "2 x g Mehl", "3 x l Wasser" and "2 x c. à s. d'huile" read their unit; "2 x L eggs" and "2 x M Eier" keep the sign.
- [x] **Untouched:** `parseGroceryLine`, `parseEditedGroceryLine`, `fromOlderRelease`, the 0.28 upgrade and the Norish archive import.
- [x] **Tidy:** the two grocery routers share one helper for parsing an edited grocery.
- [ ] **Tests:** generated lists and their rules in the ticket-01 generator; golden lines for the user stories and the range rule; the ticket-01 snapshot unchanged apart from the range and sign lines; an import test through the paste import.

## Comments

- Gatekeeper, 2026-12-05: the language vote (eccb04465 and the seven commits above) passed its gates and was rejected in review. Neon's own comparison: French "c. à s." lists voted English, Dutch lists German, German "Pkt." lists Finnish, and a wrong winner misread amounts by 1000. Opus: the editor's vote followed the reader's unit names, the app-language hint broke Dutch text for users on English, and five import tests were rewritten to compare the parse with itself. The spec was rewritten the same day; this ticket is its replacement.
- Implementer, 2026-12-05: a falling or equal range (upper not above lower in both readings) reads as at f79e88698, per ingredient-lines ticket 03; with a mark, only its lower amount changes, and only when thousands-shaped under that mark ("1.250–½ cups" in a comma list is 1250 cup, the rest as before).
- Evidence: a number with an integer part only (".5" is no evidence), whole ("1.5.2", "1,5,2" are none), and never before "/" or ":". A slash range ("1/1,000") gets no thousands. `parseIngredientLine` with no mark reads with no mark; only `parseIngredientLines` finds one.
- The editor re-reads every typed row with the typed rows' mark on each change, as it already re-parses typed rows on every emit; seeded rows return their stored line.
- Left out: the Mealie import reads its unstructured rows one at a time and gets no mark; the E2E fills the editor rows rather than one multi-line paste, because a row keeps only its first line.
- Gatekeeper, 2026-12-05, after the first reviews of the replacement (Neon standards, Neon and Opus spec): the editor part comes out (an edited seeded row carries the editor's own dot and flipped a typed "1,125 kg" to 1125 kg; the mark also flipped while typing). The dot-decimal direction comes out ("1.30 h", "3.5% Milch" and dates at a line's start showed a dot decimal and misread "1,250 kg" by 1000). The single-letter guard from 78a30b69b is narrowed to capital letters. f966dccb9 mixes the mark and the kept-sign range in one commit; left as it is.
