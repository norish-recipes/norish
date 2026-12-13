# 01: Fetch, store and serve a site's icon

**What to build:** the server side of `.scratch/site-icons/spec.md`: a site's icon is fetched once in the background, stored, served, and named by the recipe a client reads.

**Blocked by:** nothing

**Status:** done

- [x] A table holds one row per site (host without `www.`): the icon's file name or none, and when it was tried. Drizzle schema, a generated migration with a descriptive name, a repository in `packages/db`. No hand-written SQL.
- [x] The fetcher lives in `packages/shared-server` beside `downloadImage` and goes through `guardedFetch` with `getPageRenderersConfig()`: home page, the largest icon its `<link rel>` tags name, then `/apple-touch-icon.png`, then `/favicon.ico`; size and time limits; a small square WebP named by content hash under the uploads folder. An `.ico` counts when it holds a PNG, an SVG is drawn to pixels, anything else is a miss. No new dependency.
- [x] It runs on the queue: when a recipe with an address becomes usable, when a recipe's address is edited, and for the sites of existing recipes after an upgrade from any release without admin action. One fetch per site, never two at once for one host, never in an import's way. A miss is retried no sooner than 30 days later; a found icon is left alone.
- [x] A public, immutable route serves the file, let through by the auth proxy as `/ingredient-icons` is.
- [x] The full recipe a client reads and the shared link's view carry the icon's address or null.
- [x] **Tests:** the spec's unit and repository tests for this side.

## Comments

- The `site-icons` queue takes one origin per job and runs two jobs at a time. BullMQ deduplicates pending jobs by `urlHost`. A conditional database write claims the host before the visit, so even racing workers fetch once. A claim stays a miss until the file is stored. Misses become eligible after 30 days. Hits never expire.
- Successful recipe creates and edits with a source start the lookup without waiting. The shared write path covers imports, copies and archive overwrites. The scheduler checks existing recipes at boot and on its regular schedule.
- The guarded requests share 10 seconds, with up to three redirects and 1 MiB per response. Scalable icons (`sizes="any"`) rank first, then the largest declared square that fits. The decoder allows 16,777,216 input pixels and three seconds. The output is a 64 × 64 WebP under `uploads/site-icons`, named with the first 32 hex digits of its SHA-256.
- Both the full recipe and the public view return `siteIcon: string | null`. A hit is `/site-icons/<hash>.webp`, public and immutable for one year. The shared page adapter carries the field through. A read before the job finishes gets null. A later read picks up the icon.
- All six gates exited 0 on `780df7506`. One isolated production boot backfilled a pre-existing recipe from a loopback fixture. Full and shared reads agreed, and a signed-out GET returned the WebP with HTTP 200 and immutable caching.

### 2026-12-13

- A. fixed in `b74cff232`. Unfinished or failed visits retry after one day, confirmed misses after 30 days. A stored icon never expires.
- B. fixed in `e72cea1ff`. Read the first MiB of a large home page and keep the size limit for icon files.
- C. fixed in `d74f0f1ff`. Try HTTPS first. Only an HTTP source can fall back to HTTP when HTTPS is unreachable.
- D. fixed in `e9c57fad2`. Cover private and excessive redirects, link schemes and placement, invalid ICO ranges and oversized SVGs.
- E. fixed in `4095f0f1e`. Narrow link attributes, test server addresses and image results before use.
- F. fixed in `4ffafa52d`. Move the source listener into recipes and keep both write paths connected.
- G. fixed in `4095f0f1e` and `b74cff232`. Name the image, timeout, batch and retry limits.
- Sweep reads every recipe address each run: rejected, a few milliseconds in a background job; narrowing needs the host stored on the recipe or hand-written SQL.
