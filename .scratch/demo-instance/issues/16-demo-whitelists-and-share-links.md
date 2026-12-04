# 16: Whitelist the auth endpoints, close the public API, refuse share links

**What to build:** what a visitor on a Demo Instance can still reach that they shouldn't. See the spec, "What a Demo Instance refuses".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] **Auth:** under `DEMO_MODE`, `guardDemoAuthEndpoint` (`packages/auth/src/auth.ts`) allows `/sign-in/email`, `/sign-out` and `/get-session`, and refuses every other endpoint unless the session is a server admin's. `isDemoRefused` serves both lists today, so the tRPC list and the auth whitelist get their own check. The whitelist replaces `DEMO_REFUSED_AUTH_PATHS` in `packages/shared-server/src/demo-mode.ts`. In-process `auth.api.*` calls still pass.
- [ ] **Public API:** under `DEMO_MODE`, `/api/v1` answers only `health`, `health/live` and `health/ready`, for admins too. Docker, `reset.sh`, the offline probe and the iPhone app use those. Gate it in `handleOpenApiRequest` (`packages/trpc/src/openapi.ts`) and leave `openApiRouter` whole, since the API document is built from it. Drop the REST names from `DEMO_IMPORT_PROCEDURES`, since nothing reaches them.
- [ ] **Share links:** `shareLinks.create` and `shareLinks.reactivate` are refused with the demo code. Reads stay open.
- [ ] **Tests:**
  - `/list-sessions` is refused for a visitor, over the real endpoint, and answers for an admin
  - every endpoint Better Auth registers, walked from its own list, is refused for a visitor except the three: each called with its own HTTP method and filled-in path parameters, asserting 403 and the demo code, so a 404 or 405 can't pass for a refusal
  - sign in, sign out and read session work, on web and from the app's client
  - `/api/v1` refuses a recipe read and answers the health checks
  - without the flag nothing changes
- [ ] The `DEMO_MODE` section in `apps/docs/docs/configuration/server-runtime.md` lists the new refusals.
