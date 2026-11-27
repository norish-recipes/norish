# 03: Join Code hardening

**What to build:** Join Codes that last one minute, work once, and limit wrong guesses per account. See the spec, "Join Codes".

**Blocked by:** none

**Status:** ready-for-agent

- [x] `JOIN_CODE_LIFETIME_MS` becomes 1 minute. Web and mobile countdowns follow it.
- [x] A successful join clears the household's code, so a second join with it is refused like an expired one.
- [x] 5 wrong codes per account per 15 minutes, counted in a Valkey fixed window like `consumeApiKeyRequest`. A malformed code counts as wrong. Past the limit the join is refused with a translated "try again later", whatever the code. A correct code within the limit doesn't reset the count.
- [x] Web and mobile show the refusal.
- [x] Tick the join-code bullet in `.scratch/launch-roadmap/map.md` milestone 3.
- [x] **Tests:** expiry at one minute, single use, the sixth wrong try refused, the window ending lets you try again.

## Comments

- Every join try counts, the correct one too, incremented before the code is compared, so racing guesses can't slip past the limit. The fifth correct try still joins; the sixth try of any kind is refused.
- A used code is expired in place (`joinCodeExpiresAt` set to the join moment) in the join's transaction, under the household lock a racing join waits on, so the second join gets the "expired" refusal. The admin's card drops the code on `userJoined`.
- Valkey unreachable: the increment throws and the join fails (closed), so no try goes uncounted.
- The refusal is a new `limited` join refusal (`TOO_MANY_REQUESTS`), mapped in `packages/shared-react` to `common.household.joinRefused.tooManyTries` in all 18 locales, so web and mobile share it. Countdowns needed no change: they already read `joinCodeExpiresAt`.
- `settings-household.e2e.ts` reused one code for three joins; it now generates a fresh one per join. E2E not run here.
