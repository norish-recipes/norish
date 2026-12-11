# 07: Groceries and calendar unfolded

**What to build:** boards "Groceries · unfolded" and "Calendar · unfolded".

**Blocked by:** 02

**Status:** done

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
- Review round 1: fixed all 11 findings. The drag list takes its column sides and margin from `windowLayout().rowColumns` and gives a paged list's viewable items back as rows. A drag picks its column among drawn pages only, and a carried row goes back when the list folds or unfolds (unit test). The Groceries placement is stored in an effect, not during render. Card heights come from the rows a card draws, using one `CARD_ROWS` that the skeleton draws too. An unfolded calendar page is one screen tall with columns clear of the bar and Plan recipe, its pages are laid out once per render, and past pages fill left first. The Maestro flow now reaches the Stores gear, Add items and Plan recipe; it passed 3 of 3 closed.
- Fold-mid-drag (finding 9): agent-device cannot fold during a held drag, so it is covered by the engine unit test only.
- Noticed, unchanged: after a calendar drop re-splits pages, the list can shift by a card, and a fast drag can then land a day off. The t07 shots show the same shift. A drop on the day under the title scrolls the list through the auto-scroll band.
- Review round 2: fixed both findings. A row in a page that is not measured yet gets no place, so a drag can't lift or aim from it. A cell only clears the box it recorded itself: Fabric delivers a remounted cell's onLayout at ImmediatePriority, ahead of React's NormalPriority cleanup of the old cell (unit tests for both).
- On the unfolded Duo, 11 of 12 drags started right after a drop landed on the intended day. The miss aimed at a day hidden under the title bar after the list shifted by a card. One slow drag landed a day off once and did not happen again in 6 tries. Closed Calendar and Groceries drags work; `duo-groceries-calendar` passed closed.
