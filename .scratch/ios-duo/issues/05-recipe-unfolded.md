# 05: Recipe page unfolded

**What to build:** boards "Recipe · unfolded", "Recipe · scrolled, timers running" and "Recipe · scrolled, Info". Closed is the iPhone page from `.scratch/recipe-page-tabs/`, with its three tabs.

**Blocked by:** 02, and `.scratch/recipe-page-tabs/` tickets 04 and 05

**Status:** ready-for-agent

- [x] The first row holds the photo on the left, and the title, description, Glance Bar and tags on the right. The rating is the last card in Info, and ingredient rows and step ingredient lines are the ones `.scratch/recipe-page-tabs/issues/07-phone-round.md` leaves in the app; where that ticket and a board disagree, the ticket wins.
- [x] Below it, Ingredients sits on the left beside Steps / Info on the right.
- [x] On scroll, the photo row leaves and the Ingredients card stays in view, scrolling its own rows when taller than the screen.
- [x] Back, Favourite and More are in the side bar, and Cook is the glass action (ticket 02).
- [ ] **Tests:** a Maestro flow on the Duo scrolls the steps with the ingredients still visible and switches to Info.

## Comments

- 05 (01ea92906, 4dfea93c5, 7b10c19c6): unfolded, `RecipeHero` draws framed (435x272, no fade), the title block centres beside it, and `PinnedPane` keeps Ingredients 20 pt under the top (`windowLayout().pinnedPane`), scrolling its own rows past 629 pt and stopping at the row's end; `RecipeTabs apart` leaves Steps / Info on the right. A recipe with no steps shows Info alone, no switch.
- Closed Info under Cook: closed beside the side bar the photo shrinks (to 240 at least) so the switch rests above the glass action (`actionLine`); seen on the device at the top and tapped. Nutrition wrap: a placed split-bar label no longer wraps within itself.
- Folding rebuilds the page, so ingredient ticks and the picked tab reset on a fold; the scroll offset stays. Upright unfolded is the iPhone page (checked).
- Tests box open: `maestro/duo-recipe.yaml` passes closed 3 of 3 (`recipe-tabs`, `duo-bar-items` pass closed); unfolded is the agent-device walk in scratchpad `device/t05/`, as Maestro's taps miss there.

