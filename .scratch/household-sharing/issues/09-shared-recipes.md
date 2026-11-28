# 09: Shared recipes

**What to build:** A recipe Household Share lets the receiving household see the sharing household's recipes and cookbooks in its Library, search and recipe pages, read-only. See the spec, "Household Shares".

**Blocked by:** 06, 08

**Status:** done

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


### Review round 1 (2026-11-28, range c8dcc312f..fbc0e35d2)

Standards (no hard violations; duplication):

- S1 fix: "a live recipe share widens view, except under Everyone" is written in `buildPolicyCondition`, `recipeSharers` and the realtime audience; `canAccessResource` asks `policyAllows` twice; `accountAudience` re-inlines `policyAudience`.
- S2 fix: read-only is decided per button in about ten files (`!sharedFrom(...)`); one per-recipe and per-cookbook answer from shared-react.
- S3 fix: `useHouseholdSharedCopy` repeats `useSharedCopy` around a different query and mutation.
- S4 reject: the From chips are markup per app over a shared list and toggle.
- S5 fix: the "shared by" label is built at every call site, and the card renders the chip twice over.
- S6 fix: `getRecipeInfoForGroceries` runs twice; a null `shareLinkId` means "Household Share" in five signatures; `usable`, `shared` and `sharedFrom` name one fact; the `from` filter's `.max(50)` is unnamed; unclear comments.

Server:

- P1 fix (bug): events that are a household's own cross a share: import progress and the "imported" toast, enrichment status with the requester's id, Share Link events, list activity. Only recipe and cookbook content events cross.
- P2 fix: when a recipe's Owner leaves the sharing household the receiving households hear nothing. Replay of buffered events after a share ended: fixed on the client (C4).
- P3 fix (bug): a cookbook event carries member summaries computed for the acting user; with A→B→C, C can receive A's recipe title and cover through B's cookbook.
- P4 reject: a save whose check passed an instant before the share ended still completes; it is a read before the end.
- P5 fix: a shared recipe's rating average counts the sharing household's ratings, and rating filters act on them. `minRating` applied after paging: verify whether it is older than this ticket.
- P6 verify: the share lookup may run more than once per request.
- P7 fix: the archive export includes the sharing household's recipes; export covers what the household can use. Rejected: `expiresAt` on the permissions read, which the clients need to drop shared recipes on time.

Client state:

- C1 fix (bug): "not known to be shared" reads as "own", so a shared recipe shows own-recipe actions while permissions load or lag. Gate on "may use".
- C2 fix (bug): an ended share's recipes stay in inactive Library pages, recipe lists and cookbook caches, in memory and on disk.
- C3 fix (bug): a share that expires while offline or while the app is closed is never cleaned up.
- C4 fix: realtime inserts ignore the From filter and whether the share is still live.
- C5 fix (bug): a sharer's import event takes over and removes the reader's own import placeholder.
- C6 fix: the From selection outlives the share and the household, leaving an empty Library with no chip to clear.
- C7 fix: the plan and add-to-cookbook pickers offer shared recipes, which the server refuses; offline the write is queued and parked.

UI pass 4 (simulator and browser):

- U1 verify (diagnose): on iOS the invite sheet froze after Accept in the sign-in-then-return flow (seen once).
- U2 fix: a shared cookbook offers "Remove from cookbook" (web swipe) and "Add recipe" (iOS).
- U3 fix: the iOS shared cookbook page does not name the sharing household.
- U4 fix: the household chip is low contrast in dark mode on web.

Fix round 1, server (ab5ca4a67..f94be8d07): S1, S6, P1-P3, P5-P7 fixed. Crossing a share is opt-in (`acrossShares`, `shareAudiences`): only recipe and cookbook content events cross. The page-local `minRating` total is older than this ticket (2026-08-25). Fix round 1, clients (f94be8d07..7be92423f): S2, S3, S5, C1-C7, U2-U4 fixed. One `useRights().of(row)` answers what a reader may do, and "unknown" means no. U1 (the iOS invite sheet freezing after Accept) not confirmed without a device; likely cause: Accept and Close call `router.back()` on a sheet that is the stack's root after sign-in. Gates green; E2E: Library and share specs 34, offline 20, realtime 20.

### Re-review of fix round 1

Server:

- R1 reject: an edit published while the share was live can be replayed to a reader who reconnects after it ended; the reader was entitled when it was published, and the client drops it.
- R2 fix: the import status fallback returns rating averages for a shared recipe; `enrichmentStatus` gives a receiving household job details.
- R3 fix: recipes that move with their Owner are announced with every card in one payload, read by id after the move. Announce a content-free reread instead; this also settles the order problem for a reader of both households (R4).
- R5 fix: renaming a tag in the sharing household does not refresh the receiving household's recipes.
- R6 reject: a plan entry made while a recipe was the household's own keeps opening it read-only after its Owner leaves and shares it back.
- R7 fix: the rating filter on recipe lists runs after paging; with shared rows a page can come back empty. Filter before paging (this also fixes the older total).
- R8 fix: `recipeAccess` looks the shares up once per recipe.

Clients:

- R9 fix: the web Library's server-seeded first page uses the untrimmed From, so the seed is wasted after a share ends.
- R10 fix: a device clock set ahead hides a live share. The local clock ends a share only while the server cannot be reached.
- U1 fix: the invite sheet goes to the household screen (or home) when there is nothing to go back to.

This is the last fix round inside this ticket; anything further goes to the whole-branch review.

Fix round 2 (a78d915ed..728560102): R2, R3, R5 (delete included), R7, R8, R10, U1 fixed. R9 rejected: the From filter is never stored (`persistedRecipeFilters` strips it), so server and client seed the same page. Gates green at 728560102; E2E: Library and share specs 58/58, realtime 20/20. Not yet seen on a device: the invite sheet leaving for home when it is the first screen.

Open, for the final pass: the realtime test "a browser back from a network gap" failed once under load and did not reproduce in 180 runs (suspect: no timeout on opening the socket); the realtime test "a revoked session ends at the sign-in page" fails about one run in four under load because it expects exactly one 4401 close while a 401 on a data request can reach sign-in first.
