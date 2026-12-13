# 01: Fetch, store and serve a site's icon

**What to build:** the server side of `.scratch/site-icons/spec.md`: a site's icon is fetched once in the background, stored, served, and named by the recipe a client reads.

**Blocked by:** nothing

**Status:** ready-for-agent

- [ ] A table holds one row per site (host without `www.`): the icon's file name or none, and when it was tried. Drizzle schema, a generated migration with a descriptive name, a repository in `packages/db`. No hand-written SQL.
- [ ] The fetcher lives in `packages/shared-server` beside `downloadImage` and goes through `guardedFetch` with `getPageRenderersConfig()`: home page, the largest icon its `<link rel>` tags name, then `/apple-touch-icon.png`, then `/favicon.ico`; size and time limits; a small square WebP named by content hash under the uploads folder. An `.ico` counts when it holds a PNG, an SVG is drawn to pixels, anything else is a miss. No new dependency.
- [ ] It runs on the queue: when a recipe with an address becomes usable, when a recipe's address is edited, and for the sites of existing recipes after an upgrade from any release without admin action. One fetch per site, never two at once for one host, never in an import's way. A miss is retried no sooner than 30 days later; a found icon is left alone.
- [ ] A public, immutable route serves the file, let through by the auth proxy as `/ingredient-icons` is.
- [ ] The full recipe a client reads and the shared link's view carry the icon's address or null.
- [ ] **Tests:** the spec's unit and repository tests for this side.

## Comments
