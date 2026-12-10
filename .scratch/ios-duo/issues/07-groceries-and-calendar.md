# 07: Groceries and calendar unfolded

**What to build:** boards "Groceries · unfolded" and "Calendar · unfolded".

**Blocked by:** 02

**Status:** ready-for-agent

- [x] Groceries: each store is a card with its aisle subheads. Cards fill the two halves in order, each next card going under the shorter column. The Groceries / Pantry switch sits top right. The Stores gear is in the side bar (ticket 02).
- [x] Dragging and ticking keep working inside a card.
- [x] Calendar: day cards with today ringed and a + per day. Days run down the left half and then the right, in date order.
- [x] Add items and Plan recipe are the glass action.
- [ ] **Tests:** a unit test for shorter-column placement. Maestro flows on the Duo tick a grocery and plan a recipe, unfolded.

## Comments

- Card heights are computed from row counts, done lines included, and a card changes column only when the set of cards changes. Drag between stores works across the fold. Empty aisle headings stay, as today.
- The calendar pages by screenful, left then right, with today opening a page top left; a past page can end short. Unfolded, the title stays in place, and folding or unfolding reopens on today. The switch is a header item.
- The drag list gained columns; its page cells must not flatten, or a lift cancels the drag.
- Left open: `maestro/duo-groceries-calendar.yaml` runs closed (3 of 3) because Maestro's taps miss unfolded. Unfolded was walked with agent-device.
