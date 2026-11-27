# 09: Shared recipes

**What to build:** A recipe Household Share lets the receiving household see the sharing household's recipes and cookbooks in its Library, search and recipe pages, read-only. See the spec, "Household Shares".

**Blocked by:** 06, 08

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] **View reach:** the policy's view condition (`buildPolicyCondition`, `policyReach`) also reaches households with a live recipe share to the reader's household. Edit and delete reach never change.
- [ ] **No passing on:** only recipes and cookbooks the sharing household owns show, never what is shared with it.
- [ ] **Read-only:** on a shared recipe or cookbook, favouriting, rating, planning, adding to a cookbook and making a Share Link are absent. "Save to my recipes" from ticket 06 is offered instead.
- [ ] **Library:** shared recipes are marked as the canvas decided, on web and mobile, offline cache included.
- [ ] **Ending:** when the share ends or expires they disappear live.
- [ ] **Tests:** the view condition with and without a live share, an expired share, a recipe shared _to_ the sharing household not passed on, edit refused.
- [ ] **E2E:** a shared recipe appears in the receiving Library, is saved, and disappears when the share ends.
