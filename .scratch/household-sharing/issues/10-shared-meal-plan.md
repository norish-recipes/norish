# 10: Shared meal plan

**What to build:** A meal plan Household Share shows the sharing household's plan read-only in the receiving calendar on web and mobile. See the spec, "Household Shares".

**Blocked by:** 07, 08

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] **Read:** the calendar read for a range also returns, read-only, the planned items of households with a live meal plan share to the reader's household, notes included, each marked with its household.
- [ ] **Recipes:** a planned recipe from a shared plan opens read-only even without a recipe share, with "Save to my recipes" and "Add to my plan".
- [ ] **One entry:** a reader's planned item that came from a shared one (ticket 07) shows with it as one entry marked "you and the Smiths".
- [ ] **Read-only:** shared entries can't be moved, edited or deleted.
- [ ] **Presentation:** as the canvas decided, layered or switched, on web and mobile.
- [ ] **Realtime:** the sharing household's plan changes reach the receiving calendar live, and an ended share removes them.
- [ ] **E2E:** a shared plan entry shows in the receiving calendar, opens its recipe, and goes when the share ends.
