# 17: Count shop search on a Demo Instance

**What to build:** shop search is a query, so nothing counts it, yet it makes the server visit a site the visitor picks. See the spec, "Rate limits".

**Blocked by:** 16 (same file)

**Status:** ready-for-agent

- [ ] Under `DEMO_MODE`, `stores.searchShop` counts toward the 300 changes an hour per IP. Admins aren't counted, and nothing is without the flag.
- [ ] **What the visitor sees:** the toast "Too many changes, try again later.", once, on web and mobile. `createDemoRefusalLink` (`packages/shared-react/src/trpc/trpc-links.ts`) tells only of mutations today; it also tells of `DEMO_RATE_LIMITED` on a query. Refused CalDAV reads stay silent.
- [ ] `useShopSearch` doesn't retry a demo answer. In `useProductSearch` a failed search is `noAnswer`, not `foundNothing`: today any error says the shop found nothing, on every instance.
- [ ] **Tests:** the 301st shop search is refused and other queries pass; the refusal toasts once, isn't retried, and doesn't read as "found nothing".
- [ ] The `DEMO_MODE` docs section says so.

No limit for the whole demo: Mike found it too much (2026-12-03).
