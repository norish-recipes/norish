# 02: Glass page action, side-bar buttons and timer badge

**What to build:** the Duo chrome from the spec's "Chrome" section. Normal iPhones keep today's accessory.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] On the Duo, the page action (Cook, Add recipe, Add items, Plan recipe) is a bottom-bar item drawn as one custom label, so it stays bottom right as system glass beside Search. The accessory is not shown there.
- [x] Back, Favourite and More on the recipe, Filters on Recipes, the Stores gear on Groceries (today's list-settings menu), Add tag on Content, and Close in cook mode are icon bar items that iOS puts in the side bar.
- [x] A running timer shows as a clock button with the system badge (time left) in the side bar. Outside cook mode it opens `/timers`. The accessory's `TimerCapsule` is not shown on the Duo.
- [x] Try Expo Router `Stack.Toolbar` (bottom placement, `Badge`) first, and fall back to a native item. Record the choice in Comments.
- [ ] **Tests:** a Maestro flow on the Duo reaches each action and the badge, closed and unfolded. The normal-iPhone flows for the accessory still pass.

## Comments

- 02 (005f1e896, a277d7ddf, da1feb8cb, 6371d9fc9): the page action is a `Stack.Toolbar.View` (bottom glass beside Search, measured by a hidden copy, never re-keyed or it vanishes). Bottom-toolbar icon items overlap the tabs and Search, so the icons and the timer are header items, which iOS moves into the side bar.
- API for 03-08: render `<PageActionBarItem />` (reads the shell's `accessoryPlan` action) and spread `useTimerBarItems(onPress?)` into the right header items; `TabRootHeader` does both. `windowLayout().barItems` / `showsAccessory` decide bar items vs accessory.
- RNS patch updates a badge in place (a per-second rebuild closed open menus); changing it needs `expo prebuild --clean` plus a full build. Cook mode got its own stack so its Close and badge can be header items; its badge opens the cook timer pill (06 repoints).
- Box 5 open: `maestro/duo-bar-items.yaml` passes closed (3 of 4; the one failure was the shared sign-in subflow leaving the password empty). Unfolded landscape was an agent-device walk (Maestro frames are offset there). The normal-iPhone accessory flows were not rerun; left for the final pass. Settings pages get no badge yet (08).
