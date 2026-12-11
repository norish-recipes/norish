# 05: Recipe page unfolded

**What to build:** boards "Recipe · unfolded", "Recipe · scrolled, timers running" and "Recipe · scrolled, Info". Closed is the iPhone page from `.scratch/recipe-page-tabs/`, with its three tabs.

**Blocked by:** 02, and `.scratch/recipe-page-tabs/` tickets 04 and 05

**Status:** done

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
- Review round 1 (3fc65d5fe, 0e64f7ef9, 991d5c55c): one tree for both postures (`RecipeTabs arrange`), so ticks, done steps, the picked tab, nutrition portions and the hero keep across folds (seen on the device); the pinned row holds the bottom padding, so Ingredients stays 20 pt under the top to the page's end from either column.
- Closed photo: `windowLayout().recipeHero` shrinks it (floor where fullscreen clears mute; no-photo box from its own 310), and a block too tall keeps the full photo so the switch starts below the screen; Info tapped at rest and after a scroll. Fade scales with the photo; hero controls named `mute`/`badge`/`fullscreen`, passed as one frame.
- Rejected: the nested-scroll finding did not hold on the device: a drag on a card that fits scrolled the page, and a long card handed the drag to the page at its end; rubber-band inside the card not observed either way.
- Maestro closed: `duo-recipe` 3 of 3, `recipe-tabs`, `duo-bar-items`, `duo-cook` pass (screenshots in scratchpad `device/t05-fix/`). Most recipes' photo files are missing in this data, so photos show blank.
- Review round 2 (d859cc06a, 57a1e31b3, 2fe2c60e3): closed, an empty tab column draws nothing, so a lone Ingredients card sits 16 pt under the title as before; the picked tab spans every tab, so Ingredients picked closed returns after an unfold and fold, and Info picked unfolded stays on fold (seen on the device). The pinned card has `bounces={false}`; a short card scrolls the page and a long one hands off at its end.
- Rejected: the photo jump on open did not hold: recorded cold opens of three recipes on the closed Duo draw the fitted photo in the first recipe frame (scratchpad `device/t05-fix2/before-r*.png`); the fold frame can't be recorded (the screen recording is black when closed). Maestro closed: `duo-recipe` 3 of 3, `recipe-tabs`, `duo-cook` pass.
