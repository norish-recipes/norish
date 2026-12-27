# 12: Keep the screen on while shopping

**What to build:** the recipe page's switch, in the groceries list's menu.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] On both apps, built on what recipes use (`use-wake-lock.tsx`, `screen-keep-awake.tsx`), moved to where both features can import it.
- [ ] Off at first and remembered as a Device Preference. It holds only while Groceries is in front.
- [ ] Hidden where the browser can't do it, as on a recipe. The recipe page behaves as before.
- [ ] **Tests:** the switch, leaving the page releases it, and the recipe's own tests still pass.
