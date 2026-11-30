# 04: Delete `ENABLE_REGISTRATION`

**What to build:** remove the env flag nothing has read since 0.26 (`packages/config/src/env-config-server.ts:159`). Registration is the admin switch "Allow new user registration".

**Blocked by:** none

**Status:** ready-for-agent

- [x] The declaration is gone, and no current doc or `.env.example` mentions it. Versioned docs stay as they are.
- [x] Gates green.

## Comments

Only the declaration existed; the `enableRegistration` E2E helper calls the admin setting and stays.
