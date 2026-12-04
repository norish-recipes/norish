# 05: Completions in the web Library search

**What to build:** Ghost text and up to three Completions in the web Library search (`apps/web/features/library/components/header/search-input.tsx`), as picked on the canvas (`#artboard-Main`): the buttons in their own row under the field, a small → hint after the ghost text.

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency. See the spec, "Candidates and order" and "Keyboard (web)".

**Blocked by:** 01, 03

**Status:** done

- [x] **Candidates:** top-result titles from `useLibraryList`, then ingredient, tag and category names from `useLibrarySuggestions`, through the match rule.
- [x] **Keys:** → at the end accepts the ghost text; Tab always moves focus, into the Completion buttons first; Enter never takes the ghost text.
- [x] **Fill only:** accepting or clicking a Completion sets the text and the search runs as if typed. An ingredient or tag stays text, never a filter chip.
- [x] **Stale:** a Completion shows only while it matches the field's current text.
- [x] **Tests:** jsdom for keys and stale answers; E2E: type "tik", →, the field reads the title and the results match.

## Comments

- `useSearchCompletions` (web Library hook) feeds `completionsFor` the first five result titles from the grid's own `useLibraryList` read, then ingredient (locale name), tag and Category (shown label) names from `library.suggest` for the applied text; no new read. Buttons show and fill the `fill` ("Fill tikka masala").
- Completions are on in the Library only (`<SearchInput completions />`); the cookbook page's search has none, since its results are the cookbook's members, not the Library's.
- So Tab from the field reaches the Completions first, they follow the field in the DOM under it and Clear comes after them; Filters sits beside the field row. Ghost text shows only while the field has focus.
- Clicking a Completion fills the field, returns focus to it, and the 300 ms debounce runs the search as typing does.
- Review fixes: the ghost and its hint show only when the accept key takes them (focus, caret at the end, no selection, text and ghost fit unscrolled), and nothing shows or accepts while an IME composes. Right to left (`getLocaleDirection`), ← accepts and the hint shows ←; the ghost sits at the paragraph's logical end, so a Latin query in Arabic reads "ka masalatik".
- `suggestionsExcept` moved into `useLibrarySuggestions`, which now takes the applied filters, so neither app offers an applied chip back. Clear's label is `recipes.dashboard.clearSearch`.
- The E2E seeds a recipe only "tik" finds and checks it drops after the fill, in light, dark and Arabic; the harness enables every locale, since a developer's `ENABLED_LOCALES` leaked into it.
- RTL mix fix: no ghost, hint or accept key when the text's first strong letter runs against the field's direction (Latin in Arabic, Arabic in Latin); Completion buttons stay. The magnifier (left) and × (right) sit on the same physical sides as before 80a6c30ff, so unchanged.
- Review fixes: the accept key acts only with no modifier (Alt+← is Back, not a fill); a `ResizeObserver` on the field re-checks the ghost's fit on resize. The hint is a bordered key chip. The Arabic E2E case now seeds a recipe the typed prefix finds and checks it drops after the fill.
- Final review (E2E): the Arabic case failed under one worker because its second recipe's ingredient held the whole word دجاج, and search matches any word of the filled title; the seed now uses a word only the typed prefix finds. Final review: no Completions offline (`useConnectivity`), as mobile's typing suggestions.
- Final review: the applied-chip filter lives in `useLibrarySuggestions`, over held rows too (Ingredients by id, Tags and Categories in any case), so web and mobile get the same rows; mobile's `narrowRows` and `matchingCategories` copies are gone.
