# 03: Join Code hardening

**What to build:** Join Codes that last one minute, work once, and limit wrong guesses per account. See the spec, "Join Codes".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `JOIN_CODE_LIFETIME_MS` becomes 1 minute. Web and mobile countdowns follow it.
- [ ] A successful join clears the household's code, so a second join with it is refused like an expired one.
- [ ] 5 wrong codes per account per 15 minutes, counted in a Valkey fixed window like `consumeApiKeyRequest`. A malformed code counts as wrong. Past the limit the join is refused with a translated "try again later", whatever the code. A correct code within the limit doesn't reset the count.
- [ ] Web and mobile show the refusal.
- [ ] Tick the join-code bullet in `.scratch/launch-roadmap/map.md` milestone 3.
- [ ] **Tests:** expiry at one minute, single use, the sixth wrong try refused, the window ending lets you try again.
