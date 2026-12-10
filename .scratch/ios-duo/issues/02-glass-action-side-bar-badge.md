# 02: Glass page action, side-bar buttons and timer badge

**What to build:** the Duo chrome from the spec's "Chrome" section. Normal iPhones keep today's accessory.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] On the Duo, the page action (Cook, Add recipe, Add items, Plan recipe) is a bottom-bar item drawn as one custom label, so it stays bottom right as system glass beside Search. The accessory is not shown there.
- [ ] Back, Favourite and More on the recipe, Filters on Recipes, the Stores gear on Groceries (today's list-settings menu), Add tag on Content, and Close in cook mode are icon bar items that iOS puts in the side bar.
- [ ] A running timer shows as a clock button with the system badge (time left) in the side bar. Outside cook mode it opens `/timers`. The accessory's `TimerCapsule` is not shown on the Duo.
- [ ] Try Expo Router `Stack.Toolbar` (bottom placement, `Badge`) first, and fall back to a native item. Record the choice in Comments.
- [ ] **Tests:** a Maestro flow on the Duo reaches each action and the badge, closed and unfolded. The normal-iPhone flows for the accessory still pass.

## Comments
