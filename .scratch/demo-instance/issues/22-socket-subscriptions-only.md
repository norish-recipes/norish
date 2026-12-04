# 22: The WebSocket takes subscriptions only

**What to build:** the socket mounts the whole router, so a client can send queries over it. A reverse proxy counts the connection once and never sees what follows, so its request limit doesn't reach them. The apps send only subscriptions over it.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] A query or mutation over the socket is refused, on every instance. One check in the base procedure (`packages/trpc/src/trpc.ts`), on `ctx.connectionId`.
- [ ] **Tests:** over a real socket a query and a mutation are refused and a subscription works; over HTTP nothing changes. The existing test that counts a WebSocket write by IP (ticket 06) goes, as no write arrives there.
- [ ] The realtime E2E project passes.
