# 05: `DEMO_MODE` and what it refuses

**What to build:** the `DEMO_MODE` flag and the server refusals, shown on web and mobile. See the spec, "What a Demo Instance refuses".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `DEMO_MODE` is an env flag in `packages/config/src/env-config-server.ts`, off by default. It reaches web and mobile through the server config they already read.
- [ ] Under the flag, non-admin accounts are refused with `FORBIDDEN` and a demo-specific code:
  - **tRPC:**
    - `user.deleteAccount`, `user.updateName`, avatar upload and delete
    - `apiKeys.*`, site auth tokens, every `caldav.*` procedure (reads included)
    - leaving the household, household-share invites
    - uploading a video file
    - running an enrichment by hand (image generation included)
    - drawing a draft icon for a single food
  - **Better Auth**, through a before-hook next to `guardSignInMethods` (`packages/auth`):
    - `/change-password`, `/revoke-session`, `/revoke-sessions`, `/revoke-other-sessions`
    - `/update-user`
    - `/link-social`, `/unlink-account`
    - the API key plugin endpoints
- [ ] Video import from a link, and the JSON-LD video download, still work.
- [ ] Web and mobile map the demo code (in `packages/shared-react`) to the toast "Not available in the demo." in every locale. No button is hidden.
- [ ] **Tests:**
  - each refused procedure and endpoint is refused under the flag and works without it
  - an admin isn't refused
  - the client maps the code to the toast
  - **E2E** against an instance with `DEMO_MODE=true`: delete account shows the toast and the account still signs in
