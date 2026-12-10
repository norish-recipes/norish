# 02: Glass page action, side-bar buttons and timer badge

**What to build:** the Duo chrome from the spec's "Chrome" section. Normal iPhones keep today's accessory.

**Blocked by:** 01

**Status:** done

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
- Review round 1: all 11 findings fixed. Screens now declare header items through `ScreenHeader` (`components/screen-header.tsx`), which always adds the timer badge (none on a sheet), so every state of the recipe, cookbook and share-link screens and the Settings pages (via `ModalHeader`) gets it; Groceries draws its page action once over both sections, because a leaving section's toolbar cleared the new one's (Pantry had no action).
- The RNS patch keeps an item whose badge or label alone changes and toggles its `hidden` to redraw the badge; without that toggle UIKit kept drawing the old badge, and rebuilding the item every second dropped taps on it (2 of 7 Maestro runs). Spacing items are no longer sent `updateFromConfig`, which crashed. The hero and `FadeEdge` fades redraw when the window resizes (this caused the seam after unfolding). The badge adds the capsule's dot when one timer is done and another runs. Maestro signs in with the Go key, because the keyboard covered Sign in. `duo-bar-items` then passed 7 runs in a row, closed.
- Review round 2: both patch findings held and are fixed. The bar item blocks hold the header config weakly (the item cache had made a cycle), and `prepareForRecycle` clears both item caches so a recycled config cannot hand another screen the old items. On the Duo, closed: the badge ticks, the More menu stayed open 10 s with a timer running, Back / Favourite / the badge act after a push, back and a second push, and `duo-bar-items` passed.
- Gatekeeper: done with box 5 open on purpose. Closed passes in Maestro, unfolded was walked with agent-device (Maestro cannot tap there), and the normal-iPhone accessory flows run in the final pass. Rejected: the duplicated index-insert block inside the RNS patch (follows upstream). Open observation, not this ticket: Back does nothing on a recipe opened only by deep link (`router.back()` with no history).
