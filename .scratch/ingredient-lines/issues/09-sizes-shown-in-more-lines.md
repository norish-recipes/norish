# 09: Sizes are shown in more lines

**What to build:** the gaps ticket 08 left, on Mike's ask (2026-12-06, "can't all of these be fixed easily?"). Display only, as ticket 08.

**Blocked by:** 08

**Status:** done

- [x] **A size after a unit** is coloured: "1 cup large shrimp" shows "cup" and "large" in the unit colour.
- [x] **A line with no amount** is coloured: "large eggs". A heading never is.
- [x] **Punctuation after the size:** "2 large, eggs", "2 large. eggs" and "2 large) eggs" colour "large", and the text on screen is unchanged (no space added before the punctuation). A word that goes on ("large-ish", "large/medium", "large's", "largest") stays plain.
- [x] **German "ss" spellings** are size words in the shipped Ingredient Words: "gross", "grosse", "mittelgross", "mittelgrosse" (Swiss spelling, and what capitals fold to).
- [x] **Tests** for each, in the rule's unit test and the component tests; the E2E case gains "1 cup large shrimp" and "large eggs".

Left as is: a size inside markdown ("**large** eggs") stays plain; the renderer owns markup.

## Comments

- **Rule.** `sizeOfLine(name, rules)` reads only the name: not a heading, and its leading run of letters, marks and digits is a size word, followed by whitespace, the end, or one of `, . ; : )`. A word that goes on ("large-ish", "large/medium", "large's", "largest") is no size. It returns `{ size, rest, joined }`; `joined` means the rest follows with no space, so the apps add none. Amount and unit no longer matter.
- **Render.** Web: a unit and a size are separate unit-styled spans, so "1 cup large shrimp" reads with the usual gap; a joined size shares the name's span with its rest, so no gap appears. Mobile: the size's own `Text` carries a trailing space only when a spaced rest follows.
- **German words.** "gross", "grosse", "mittelgross", "mittelgrosse" are in the default German `sizes`. There is no version stamp: at startup `syncShippedWords` rewrites an `ingredient_words` row whose `isOverridden` is not true when its content differs from the shipped file, so unedited instances pick the words up on the next boot, and an edited set stays as it is (ADR-0037).
- **Moved.** No snapshot or fixture. "grosse Eier" and "große Eier" now give the same food key. Food matching strips these words too, so a name starting "gross" or "grosse" now loses it like "groß".
- **Not covered by a test.** The mobile amount and unit conditions live in no code now; the mobile parents call `sizeOfLine(name, rules)` and the mobile tests pass a size straight to `Line`.
- **"gross" left out.** The bare German "gross" collides with English ("gross weight"), and sizes are also stripped by food matching and read by nutrition as one piece; "grosse", "mittelgross" and "mittelgrosse" carry the German forms.
- Gatekeeper, 2026-12-06: commits 0826610d3..01d64729b. Review by Terra: one finding, fixed (the bare "gross" is English too, and the size words also feed food matching and nutrition's piece rule); a test for each mobile parent added. Verified on 4c52e6b83: six gates, docs gates, E2E 347 + 10 on the base path, no flakes; the fixes on top ran format, lint, typecheck, tests, build and the spec. iPhone: five flows once each and the eight hand-checked lines, on a build of 01d64729b.
