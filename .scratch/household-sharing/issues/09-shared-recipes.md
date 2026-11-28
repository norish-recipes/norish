# 09: Shared recipes

**What to build:** A recipe Household Share lets the receiving household see the sharing household's recipes and cookbooks in its Library, search and recipe pages, read-only. See the spec, "Household Shares".

**Blocked by:** 06, 08

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **View reach:** the policy's view condition (`buildPolicyCondition`, `policyReach`) also reaches households with a live recipe share to the reader's household. Edit and delete reach never change.
- [x] **No passing on:** only recipes and cookbooks the sharing household owns show, never what is shared with it.
- [x] **Read-only:** on a shared recipe or cookbook, favouriting, rating, planning, adding to a cookbook and making a Share Link are absent. "Save to my recipes" from ticket 06 is offered instead.
- [x] **Library:** shared recipes are marked as the canvas decided, on web and mobile, offline cache included.
- [x] **Ending:** when the share ends or expires they disappear live.
- [x] **Tests:** the view condition with and without a live share, an expired share, a recipe shared _to_ the sharing household not passed on, edit refused.
- [x] **E2E:** a shared recipe appears in the receiving Library, is saved, and disappears when the share ends.

## Comments

- One rule, two reaches: `policyReach`/`policyAllows` (packages/config) take the reader's sharers and a new `use` action, view without shares, for anything the reader's own data points at (favourite, rate, plan, file, Share Link, a grocery's recipe line, an import ending on a recipe, favourites/rating filters). `buildPolicyCondition(…, "view")` reads `getHouseholdsSharingWith` once per query and becomes `household_id = ANY(…)`, a bitmap index scan; clients get the sharers (id, name, expiry) on `permissions.get` and `selectSharedFrom` marks a row shared.
- Deviation: the household name rides on `permissions.get`, not on each recipe and cookbook DTO, because the realtime echo of a recipe is one payload for both households; the DTO's `householdId` plus that list mark and filter with no extra request.
- Second save: `share_link_copies.share_link_id` is nullable (0100) with a `source_cookbook_id`; a share save remembers the source recipe or cookbook with no link, and finds any earlier copy of that source, Share Link copies included, then falls back to URL reuse. New procedures `householdShares.copy` / `householdShares.save` (uncaptured, like the router).
- Groceries stay allowed: a line added from a shared recipe is stored as hand-added (no reference across the boundary). Imports (pending, failed) and "imported" toasts stay the household's own; created/changed/deleted events fan out through `policyAudience`'s `sharedWith`.
- Ending: `shareChanged` and a timer at the soonest sharer expiry run `rereadShares`, which drops unobserved cached recipes/cookbooks no longer in view and rereads the reader-scoped keys; an open page rereads to the normal not-found state.
- Ticket 10: `canAccessResource("view")` and `buildPolicyCondition` are the seams to widen for planned recipes of a shared plan; `useHouseholdSharedCopy` and `HouseholdCopyPill` / `useCopyHeaderItem` give Save on such a page.
- Not seen on a device or in a real browser beyond the E2E; mobile is typechecked and unit-tested only.

