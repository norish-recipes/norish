# 04: Cookbook Share Links

**What to build:** Generalise Share Links to name a recipe or a cookbook, and give cookbooks their Share Links on web and mobile. See the spec, "Share Links".

**Blocked by:** 01

**Status:** done

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **Schema:** a Share Link names exactly one target: a recipe, a cookbook, or later a planned recipe (ticket 05). The existing `recipe_shares` rows carry over unchanged.
- [x] **Create:** from a cookbook, by whoever can edit it, with the same expiry policies. Revoking, reactivating and deleting work as they do for recipes.
- [x] **Page:** the public cookbook page shows title, cover and the cookbook's current recipes. Each recipe opens the read-only recipe view under the same token, never a token of its own.
- [x] **Inventory:** Share Link settings on web and mobile list cookbook links next to recipe links.
- [x] **Mobile:** create and manage a cookbook's Share Link from the cookbook.
- [x] **E2E:** make a cookbook link, open it signed out, open a recipe from it, revoke it.

## Comments

- Schema: `recipe_shares` is renamed `share_links` (0094) and gets a nullable `cookbook_id` beside a now-nullable `recipe_id`, with a `num_nonnulls(...) = 1` check (0095); ticket 05 adds a `planned_item_id` column and joins it to the check. Rows and tokens carry over untouched. The tRPC surface moved from `recipes.share*` to a `shareLinks` router with its own realtime domain; inputs and DTOs name a `target: { kind, id }`, inventory rows a `name`.
- A cookbook's recipe is read at `/share/<token>/recipes/<recipeId>` (media under the same path, the cover at `/share/<token>/cover/<file>`); every read checks the link is active, the maker may still view the cookbook, and the recipe is in it now and viewable by the maker.
- `shareLinks.getShared` answers a `kind`-tagged view (recipe or cookbook) so one seed and one query serve both pages; `useSharedRecipeQuery` became `useSharedViewQuery`.
- Deviation: the `/share/[token]` loading state is still the recipe skeleton for both kinds (the route can't know the kind before it reads). The mobile sheets and Copy field (link icon + share circle) are not yet seen on a device; the web panel's icon buttons gained labels.
- Docs writer: Settings → "Share links" (renamed, a Kind column on web, kind in the mobile subtitle); cookbook pages get Share (web menu, mobile header menu); the public cookbook page with banner cover; the moderation card is "Share link moderation".

### Review round 1 (2026-11-27, range 9a3af1c37..9870aa7b7)

Standards (no hard violations):

- S1 verify: mobile's typed routes come from the gitignored `.expo/types`; confirm typecheck passes from a clean checkout and with freshly generated types.
- S2 reject: web `LinkField` and mobile `CopyField` are each app's UI; the strings are already shared.
- S3 reject: one `link` prop on `CopyField` is the smaller design, and the canvas names `CopyField` as the link row.
- S4 verify: `LinkField`'s `openable` flag; inline it if only one value is ever passed.
- S5 reject: `use-shared-view-query` is a shared-react read hook like the others both apps use.
- S6 fix: the web cookbook menu builds the same `Dropdown.Item` block three times.

Spec:

- P1 reject, note for Mike: the service worker serves images and share pages a browser already cached after a revoke; same as recipe links today, and it replays only what that browser was served.
- P2 reject: a read that passed the active check before a revoke committed is a read before the revoke.
- P3 fix (bug): the public cover route serves any file name in the cookbook's folder, not only the current cover.
- P4 fix (bug): covers on the public page get the base path twice.
- P5 reject, note for Mike: offline writes queued under the old `recipes.share*` names fail after the upgrade; mapping them would be a legacy shim.
- P6 fix (bug): Android's share button sends no link (`Share.share({ url })` is iOS only).
- P7 fix: the share route's loading fallback is the recipe skeleton for cookbook links too.

UI pass (simulator and browser, tickets 02-04):

- U1 fix: a revoked cookbook link reads "Recipe not found"; a dead Share Link needs wording that fits every kind.
- U2 verify, fix: the web share panel lists a link by its record id and shows no link row.
- U3 verify (diagnose): on web the household card did not update after a rename or a new join code until reload, with the socket closed. Reproduce on a fresh server, fix what is real, and cover it with an E2E check.
- U4 fix: the Share links table hides its actions at phone width.
- U5 verify: Share links table rows have no copy or open; add them only if an existing link's URL can be rebuilt.
- U6 fix: the mobile share sheet's empty state is plain text, not `EmptyCard`.
- U7 fix: the public cookbook banner without a cover shows an icon on desktop and a bare block at phone width.
- U8 verify: iOS join refusals show a generic "Operation failed" title above the outcome.
- U9 verify: the cookbook's share action is labelled "Share link" on iOS and "Share" on web; match the recipe's share action on each platform. The other wording notes are older copy outside these tickets: rejected.
- U10 reject: recipe images 404 on the public page because this dev database has no upload files.

Fix round 1 (7895ca6ba..5dd774405): S6, P3, P4, P6, P7, U1, U2, U4, U5, U6, U7, U8 fixed; S4 fixed (the flag is gone). S1, U9 checked: no change needed. U3 was the stale dev server; an E2E check now covers the live rename. The Android fix deleted three copy-field tests; restored in 5dd774405. Re-review of the range by a second model found no defects. All seven gates green at d7f62694d, and format, lint, typecheck and tests at 5dd774405 (a test-only commit; the independent gate run was not repeated). E2E: `cookbook-share-links` and `settings-household` pass. The fixed web and mobile screens get looked at again in the next UI pass.
