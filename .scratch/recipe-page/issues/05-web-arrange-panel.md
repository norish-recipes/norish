# 05: Arrange page panel on web

**What to build:** the Arrange page item in `actions-menu.tsx` and its panel. See the spec, "Arranging".

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [ ] Signed-in readers see **Arrange page**, and it opens a Norish `Panel`.
- [ ] Every section has a drag handle (`@dnd-kit/sortable`) and a show/hide switch that writes its Hidden Item. On desktop the sections are in two columns you can drag between.
- [ ] Recipe page colour and Reset to default are in the panel. Reset clears the order and the section Hidden Items.
- [ ] The page behind the panel updates with each change.
- [ ] The Preferences card loses the section Hidden Items and recipe page colour.
- [ ] Every locale is translated, and the locale keys test passes.
- [ ] **Tests:** the web E2E from "Testing Decisions" 2.

## Comments
