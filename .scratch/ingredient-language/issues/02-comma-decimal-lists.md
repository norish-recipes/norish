# 02: A recipe's own numbers decide its decimal mark

**What to build:** `parseIngredientLines` finds a comma-decimal list from its amounts and reads a dot before three digits as a thousands mark there. See the spec, "Solution" and "Implementation Decisions". The language vote built first under this ticket comes out.

**Blocked by:** 01

**Status:** done

- [x] **Take out the language vote:** commits 6054d5e55, 9d401f032, cf9a83a3f, 42f334dc7, 497700418, 8aabd4830 and eb470729d are reverted. Nothing of the vote, the hint, the spelling table or the per-language range words is left.
- [x] **The mark:** `parseIngredientLines(lines, units)` looks at the lines' leading amounts. A list that shows a comma decimal (a comma followed by one or two digits, or after a lone zero) and no dot decimal is a comma-decimal list. One amount is enough. A number inside a name, a heading or parentheses shows nothing.
- [x] **In a comma-decimal list:** a dot before exactly three digits ending in 0 is a thousands mark, for every unit and for no unit; a comma before three digits is a decimal. Every other list reads as today.
- [x] **Ranges:** one rule in every list. Read both ends plainly and with the thousands marks. Only one reading ascending: that one. Both ascending: the thousands reading only when every end has a thousands mark. Falling or equal: one amount, as before.
- [x] **The editor and the single-line entries are unchanged:** `parseIngredientLine` takes no mark, and the editor's row parse and cache are as they were before this ticket.
- [x] **A kept multiplier sign doesn't break a range:** "2-3× M Eier" and "2-3 × x2" are 2 to 3 with the sign in the name.
- [x] **The sign is dropped only when the rest of the line has no unit:** "2x eggs" and "2-3x eggs" lose it; "2 x g Mehl", "2 x EL Öl", "2 x L eggs" and "2 x 400 g tins" keep it and read as before.
- [x] **Untouched:** `parseGroceryLine`, `parseEditedGroceryLine`, `fromOlderRelease`, the 0.28 upgrade and the Norish archive import.
- [x] **Tidy:** the two grocery routers share one helper for parsing an edited grocery.
- [x] **Tests:** generated lists and their rules in the ticket-01 generator; golden lines for the user stories and the range rule; the ticket-01 snapshot unchanged apart from the range and sign lines; an import test through the paste import.

## Comments

- Gatekeeper, 2026-12-05: the language vote (eccb04465 and the seven commits above) passed its gates and was rejected in review. Neon's own comparison: French "c. à s." lists voted English, Dutch lists German, German "Pkt." lists Finnish, and a wrong winner misread amounts by 1000. Opus: the editor's vote followed the reader's unit names, the app-language hint broke Dutch text for users on English, and five import tests were rewritten to compare the parse with itself. The spec was rewritten the same day; this ticket is its replacement.
- Gatekeeper, 2026-12-05, after the first reviews of the replacement (Neon standards, Neon and Opus spec): the editor part comes out (an edited seeded row carries the editor's own dot and flipped a typed "1,125 kg" to 1125 kg; the mark also flipped while typing). The dot-decimal direction comes out ("1.30 h", "3.5% Milch" and dates at a line's start showed a dot decimal and misread "1,250 kg" by 1000). The single-letter guard from 78a30b69b is narrowed to capital letters. f966dccb9 mixes the mark and the kept-sign range in one commit; left as it is.
- Implementer, 2026-12-05, after the narrowing: falling and equal ranges read as before (ingredient-lines ticket 03); in a comma-decimal list only a thousands-shaped lower amount changes ("1.250–½ cups" is 1250 cup). Comma evidence is a whole leading amount, never before "/" or ":"; any dot decimal in a line's leading quantity cancels ("1/2-1.5", "1,000.5", ".5").
- The editor and `parseIngredientLine` are as at 47820af9a: f79e88698 still held the vote's editor code, so 47820af9a is the baseline, and the differential compares lists against it.
- A multiplier sign comes out only where the line read without it keeps the same amounts, compared as written without thousands, and the next word is not a capital no letter follows ("L", "L,", "L)", "T-bone" keep it). The zero condition stays: a zero reads as no amount either way. "2-3 × x2" is 2 to 3 with name "x2"; "2 × g" reads as "2 g" does.
- The import test is a case in `ingredient-ranges.e2e.ts`, whose structured paste needs no AI. The Mealie import reads rows one at a time and gets no mark.
- Gatekeeper, 2026-12-05, final: commits c9bd9683d..83fb6fba. Reviews of the replacement: Neon standards, Neon and Opus spec, Neon re-review; after Neon's quota ran out, Haiku standards and two Opus reviews with their own comparisons (the last round has no cross-family review). The multiplier sign leaked in every round and was cut back to lines with no unit behind it. A dot decimal anywhere in a list cancels the comma rule. Logged, not fixed: "1,000-1,500" typed alone in a grocery's amount field reads 1.5; a "." list marker cancels a comma list; "100 g #foo" gets the name "# foo".
- Gatekeeper, 2026-12-06: cross-family review of the last round by Terra, since Neon could not run. One finding, rejected: a leading "1,5% Milch" or "1,5 h ruhen" makes a list comma-decimal, so its "1.000 g Mehl" is 1000. A comma before one or two digits is a decimal mark whatever follows it, so the line does show how the recipe writes decimals. `fromOlderRelease`: 0 differences over its 2,000 stored shapes.
- Gatekeeper, 2026-12-06, Terra's second pass (50,000 lines, 20,000 lists, 20,000 stored shapes, 12 mutants, all killed): one finding, fixed in d6a3d9ee5. A dot before three digits not ending in 0 ("1.125") or before four digits did not cancel a comma list. The cancel is now built from the thousands shape itself: every dot before a digit cancels unless it is a whole dot thousand. `fromOlderRelease`: 0 differences.
