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

### Review round 1 (2026-11-27, range d7a4f8dfb..793eee2b0)

Standards:

- S1 fix: the fixed-window counter is written twice (`join-code-rate-limit.ts`, `api-key-rate-limit.ts`); one helper.
- S2 reject: docs and release notes are ticket 11.
- S3 fix: `joinOnce` narrows `"joinCode" in target` in two separate blocks; fold them.
- S4 reject: the same narrowing in the subscription is ordinary union narrowing in another package.
- S5 reject: `as never` in the router tests is that file's existing pattern and not a banned escape.

Spec:

- P1 fix (bug): every join uses up a try, so right codes and "already a member" / "busy" refusals count. The spec says 5 wrong codes. Count up front, give the try back when the refusal is not a wrong code.
- P2 verify: the countdown compares the server's expiry with the device clock; with a 60 s code a skewed clock misleads. Use a server-clock offset only if the client already keeps one; otherwise leave it and report.
- P3 reject: a join that loses to a regenerate reads "invalid", which is true of a replaced code; the spec asks for the expired wording only after a successful join.
- P4 fix: `realtime.e2e.ts` makes its code in `beforeAll` and joins much later; make the code right before the join.
