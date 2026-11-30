# 06: Per-IP mutation limits on a Demo Instance

**What to build:** two per-IP fixed windows on tRPC mutations, active only under `DEMO_MODE`. See the spec, "Rate limits".

**Blocked by:** 05

**Status:** ready-for-agent

- [x] **Imports and uploads**, 20 an hour:
  - every recipe import (URL, paste, images, archive, video)
  - every image upload (recipe, gallery, step, cookbook, ingredient icon)
- [x] **Every other mutation**, 300 an hour. Queries aren't counted.
- [x] Counting:
  - Counted with `consumeFixedWindow` (`packages/auth/src/secondary-storage.ts`).
  - The key is the client IP, resolved through `TRUSTED_PROXIES` the way Better Auth already does it.
  - Over the limit: `TOO_MANY_REQUESTS`, shown as a translated "Too many changes, try again later." on web and mobile.
- [x] Without the flag nothing is counted.
- [x] **Tests:**
  - the 21st import from one IP is refused while another IP still imports
  - the 301st grocery tick is refused
  - queries pass
  - nothing is counted without the flag

## Comments

- Guard: `consumeDemoAllowance` in `packages/trpc/src/demo-mode.ts`, called for `type === "mutation"` in `authedProcedure`'s demo middleware right after `assertAllowedInDemo`; lists and limits (`DEMO_IMPORT_PROCEDURES`, `DEMO_IMPORT_LIMIT` 20/h, `DEMO_MUTATION_LIMIT` 300/h, `demoLimitOf`) sit beside the refusals in `packages/shared-server/src/demo-mode.ts`. Every non-admin mutation passes `authedProcedure`; there are no public mutations, and WebSocket carries subscriptions only.
- Import/upload list: `recipes.importFromUrl` (also video URLs), `importFromPaste`, `importFromImages`, `archive.importArchive`, `recipes.uploadImage|uploadGalleryImage|uploadStepImage`, `cookbooks.uploadImage`, `ingredients.uploadIcon`, plus REST `recipeImportUrl|recipeImportPaste`. Video and avatar uploads are refused (05). No upload bypasses tRPC: the only other POST routes are Better Auth and tRPC itself.
- IP: `clientIpOf` (`packages/auth/src/client-ip.ts`) runs Better Auth's own `getIPFromHeader` with `TRUSTED_PROXIES` over `X-Forwarded-For` plus the socket peer as the last hop. The custom server writes the peer into `x-norish-peer-address` over any client value, since Next drops the socket. Deviation: Better Auth alone believes a direct client's header; this does not. Without `TRUSTED_PROXIES` the key is the peer.
- Order: a refused action (05) throws first and is never counted; a request past the limit is not counted (`consumeFixedWindow`'s cap). An idempotent replay returns before the guard, uncounted.
- Admins are not limited, as they are not refused in 05: the spec limits the shared visitors' account, and the only admin is the maintainer.
- Over the limit: `TOO_MANY_REQUESTS` with refusal `DEMO_RATE_LIMITED`; `toastDemoRefusal` in shared-react maps it to `common.errors.demoRateLimited`, so both apps show it wherever they show a demo refusal. The Outbox already classes a 429 as ambiguous: three backed-off retries (2 s, 4 s), then parked, never dropped.
- Not covered by a test: the one-line peer header write in `packages/api/src/startup/http-server.ts` (needs a booted Next server; the E2E `demo` project is where it would land).
