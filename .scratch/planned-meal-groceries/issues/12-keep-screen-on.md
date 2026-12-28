# 12: Keep the screen on while shopping

**What to build:** the recipe page's switch, in the groceries list's menu.

**Blocked by:** none

**Status:** done

- [x] On both apps, built on what recipes use (`use-wake-lock.tsx`, `screen-keep-awake.tsx`), moved to where both features can import it.
- [x] Off at first and remembered as a Device Preference. It holds only while Groceries is in front.
- [x] Hidden where the browser can't do it, as on a recipe. The recipe page behaves as before.
- [x] **Tests:** the switch, leaving the page releases it, and the recipe's own tests still pass.

## Comments

- New Device Preference `groceryKeepScreenOn`, default off. It holds on the list and the Pantry view; the switch is only in the list's menu.
- Web asks again when a hidden tab returns; the recipe page still switches off there. A browser refusal leaves the switch on.
- iPhone releases while a pushed screen or sheet (add, edit, a recipe) covers Groceries, as on a recipe. Not checked on a device.

### Review (c333695d4, f54a07c05)

- Standards (Neon low): no violations. One judgement call, fixed in `ffb00d260`: the Groceries root watched the tab's visibility itself and handed the hook an empty callback. The hook now has `useHoldWakeLockWhileVisible` and its callback is optional.
- Spec (Neon medium): no findings on either app. Traced: web releases on leaving Groceries and on switching off, asks again when a hidden tab returns, hides the switch where the browser can't; iPhone releases under a sheet, a pushed screen and another tab, and a recipe opened from Groceries keeps its own tag; an older stored preference without the key reads as off.
- Left for the simulator: that the screen really stays on, and lets go under a sheet.
- Exit verify at `ffb00d260` (Haiku): cycles, format, lint, typecheck, tests (uncached) and build all exit 0.
- Simulator pass (2026-12-28): the switch is in the menu, switches and survives a relaunch; iOS's idle-timer flag was on with Groceries in front and off under the Add sheet and on other tabs. Real dimming was not watched.
