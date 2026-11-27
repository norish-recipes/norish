# 04: Cookbook Share Links

**What to build:** Generalise Share Links to name a recipe or a cookbook, and give cookbooks their Share Links on web and mobile. See the spec, "Share Links".

**Blocked by:** 01

**Status:** ready-for-agent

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
