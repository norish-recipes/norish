# 07: Fill arrow on mobile Search

**What to build:** A ↖ fill arrow on each typing-suggestion row of mobile Search, as picked on the canvas (`#artboard-IosSearch`): the arrow is its own button after the row, Narrow-to rows keep their +.

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency. Tapping it puts the row's whole text in the bar ("Korean Fried Chicken") through `setText` (`apps/mobile/src/features/search/hooks/use-search-field.ts`) without confirming a search or adding a filter. See the spec, "Solution".

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [ ] **Rows:** the rows from `use-typing-suggestions.ts` are ordered through the match rule; each gets the arrow.
- [ ] **Fill only:** no Recent Search is made, no filter chip is added, the keyboard stays up and the rows update for the new text.
- [ ] **Tests:** a component test for the fill; device check on the iOS Simulator.
