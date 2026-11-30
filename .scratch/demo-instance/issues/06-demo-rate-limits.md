# 06: Per-IP mutation limits on a Demo Instance

**What to build:** two per-IP fixed windows on tRPC mutations, active only under `DEMO_MODE`. See the spec, "Rate limits".

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] **Imports and uploads**, 20 an hour:
  - every recipe import (URL, paste, images, archive, video)
  - every image upload (recipe, gallery, step, cookbook, ingredient icon)
- [ ] **Every other mutation**, 300 an hour. Queries aren't counted.
- [ ] Counting:
  - Counted with `consumeFixedWindow` (`packages/auth/src/secondary-storage.ts`).
  - The key is the client IP, resolved through `TRUSTED_PROXIES` the way Better Auth already does it.
  - Over the limit: `TOO_MANY_REQUESTS`, shown as a translated "Too many changes, try again later." on web and mobile.
- [ ] Without the flag nothing is counted.
- [ ] **Tests:**
  - the 21st import from one IP is refused while another IP still imports
  - the 301st grocery tick is refused
  - queries pass
  - nothing is counted without the flag
