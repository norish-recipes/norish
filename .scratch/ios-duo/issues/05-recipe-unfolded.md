# 05: Recipe page unfolded

**What to build:** boards "Recipe · unfolded", "Recipe · scrolled, timers running" and "Recipe · scrolled, Info". Closed is the iPhone page from `.scratch/recipe-page-tabs/`, with its three tabs.

**Blocked by:** 02, and `.scratch/recipe-page-tabs/` tickets 04 and 05

**Status:** ready-for-agent

- [ ] The first row holds the photo on the left, and the title, description, Glance Bar and tags on the right. The rating is the last card in Info, and ingredient rows and step ingredient lines are the ones `.scratch/recipe-page-tabs/issues/07-phone-round.md` leaves in the app; where that ticket and a board disagree, the ticket wins.
- [ ] Below it, Ingredients sits on the left beside Steps / Info on the right.
- [ ] On scroll, the photo row leaves and the Ingredients card stays in view, scrolling its own rows when taller than the screen.
- [ ] Back, Favourite and More are in the side bar, and Cook is the glass action (ticket 02).
- [ ] **Tests:** a Maestro flow on the Duo scrolls the steps with the ingredients still visible and switches to Info.

## Comments
