# 04: Cookbook Share Links

**What to build:** Generalise Share Links to name a recipe or a cookbook, and give cookbooks their Share Links on web and mobile. See the spec, "Share Links".

**Blocked by:** 01

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] **Schema:** a Share Link names exactly one target: a recipe, a cookbook, or later a planned recipe (ticket 05). The existing `recipe_shares` rows carry over unchanged.
- [ ] **Create:** from a cookbook, by whoever can edit it, with the same expiry policies. Revoking, reactivating and deleting work as they do for recipes.
- [ ] **Page:** the public cookbook page shows title, cover and the cookbook's current recipes. Each recipe opens the read-only recipe view under the same token, never a token of its own.
- [ ] **Inventory:** Share Link settings on web and mobile list cookbook links next to recipe links.
- [ ] **Mobile:** create and manage a cookbook's Share Link from the cookbook.
- [ ] **E2E:** make a cookbook link, open it signed out, open a recipe from it, revoke it.
