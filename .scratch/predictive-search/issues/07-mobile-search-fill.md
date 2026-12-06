# 07: Fill arrow on mobile Search

**What to build:** A ↖ fill arrow on each typing-suggestion row of mobile Search, as picked on the canvas (`#artboard-IosSearch`): the arrow is its own button after the row, Narrow-to rows keep their +.

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency. Tapping it puts the row's whole text in the bar ("Korean Fried Chicken") through `setText` (`apps/mobile/src/features/search/hooks/use-search-field.ts`) without confirming a search or adding a filter. See the spec, "Solution".

**Blocked by:** 01, 03

**Status:** done

- [x] **Rows:** the rows from `use-typing-suggestions.ts` are ordered through the match rule; each gets the arrow.
- [x] **Fill only:** no Recent Search is made, no filter chip is added, the keyboard stays up and the rows update for the new text.
- [x] **Tests:** a component test for the fill; device check on the iOS Simulator.

## Comments

- `byMatch` (`search-suggestions.ts`) orders each section through `rankCompletions`: a row named exactly as typed first (the rule leaves those out), then rule order, then rows the rule doesn't match, in server order. Recipes and Narrow-to are ranked separately; `narrowRows` moved into `useTypingSuggestions`.
- The ↖ is `CardRow`'s new `after` slot, beside the pressable row: inside it, iOS VoiceOver merged it into the row's label and could not reach it. The Recent Search ↖ moved there too (shared `FillArrow`). Labels reuse `common.completions.fill` ("Fill chicken"), so no new strings.
- Fill reuses `field.edit` (typed event, `setText`, focus): no Recent Search, no chip, keyboard stays.
- Device check on iPhone 18 Pro, light and dark: recipe and Narrow-to fills, labels in the snapshot. Screenshots: `t07-typing.png`, `t07-filled.png`, `t07-dark.png` in the session scratchpad.
- Review fixes: the ↖ is a 44 pt square with no hitSlop, the `after` wrapper's padding down to 2 pt so the icon stays put; a tap anywhere at the row's end fills (device check: a corner tap filled, `t07b-typing.png`).
- `byMatch` names a row as typed through the match rule's own `namedAsTyped` (its fold, final sigma included); `rankCompletions` uses the same.
- The app mirrors in Arabic (`ar` is in `CFBundleLocalizations`, RN allows RTL by default), so the arrow turns to top-right when `I18nManager.isRTL`. A test on the real `CardRow` keeps `after` outside the row's button.
- Final review: a row's ↖ shows only while the row matches the field's current text (`matchesTyped`, the match rule or named as typed); a row stale for the new text keeps its own press but has no arrow, so it never overwrites newer text.
- Final review round 2: every row asked for the field's current text keeps its ↖ (`searchWords === suggestionText(text)`), as a recipe found by an ingredient or another locale's name does not match by name; a row left from older text keeps it only while `matchesTyped`.
