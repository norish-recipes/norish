# 05: `DEMO_MODE` and what it refuses

**What to build:** the `DEMO_MODE` flag and the server refusals, shown on web and mobile. See the spec, "What a Demo Instance refuses".

**Blocked by:** none

**Status:** ready-for-agent

- [x] `DEMO_MODE` is an env flag in `packages/config/src/env-config-server.ts`, off by default. It reaches web and mobile through the server config they already read.
- [x] Under the flag, non-admin accounts are refused with `FORBIDDEN` and a demo-specific code:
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
- [x] Video import from a link, and the JSON-LD video download, still work.
- [x] Web and mobile map the demo code (in `packages/shared-react`) to the toast "Not available in the demo." in every locale. No button is hidden.
- [x] **Tests:**
  - each refused procedure and endpoint is refused under the flag and works without it
  - an admin isn't refused
  - the client maps the code to the toast
  - **E2E** against an instance with `DEMO_MODE=true`: delete account shows the toast and the account still signs in

## Comments

- tRPC: one middleware in `authedProcedure` (`packages/trpc/src/middleware.ts`) calls `assertAllowedInDemo(path, ctx.isServerAdmin)`; the list is `DEMO_REFUSED` in `packages/trpc/src/demo-mode.ts`: `user.deleteAccount`, `user.updateName`, `user.uploadAvatar`, `user.deleteAvatar`, `user.apiKeys.*`, `siteAuthTokens.create|update|remove`, `caldav.*`, `households.leave`, `householdShares.create|renewInvite`, `recipes.uploadGalleryVideo`, `recipes.requestEnrichment`, `ingredients.generateIcon`. It runs before input parsing.
- Better Auth: `guardDemo` beside `guardSignInMethods` in `packages/auth/src/auth.ts`, list `DEMO_REFUSED_AUTH_PATHS`: `/change-password`, `/revoke-session(s)`, `/revoke-other-sessions`, `/update-user`, `/link-social`, `/unlink-account`, `/api-key/*`. A call without a session (tRPC's own API key writes) is left to the endpoint; `/sign-out` is untouched. The two are plain functions under one `hooks.before`, since a middleware called from a middleware answers as the response.
- Code `NOT_IN_DEMO` in `@norish/shared/contracts/demo`: tRPC carries it as `data.refusal` (`refusedError`), Better Auth as `code`. `isDemoRefusal`/`showDemoRefusal` in `shared-react/platform` read both; `PlatformProvider` wraps `showError` with it, and the call sites with their own toasts (share invites, icon drawing, web enrichment and video upload, both apps' password and sign-in-method screens) call it first.
- `DEMO_MODE` reaches the apps as `demoMode` on `config.authProviders` (and `useAuthProvidersQuery`); the web login page can read `SERVER_CONFIG` as it reads the rest.
- Decided: site auth token reads stay open (refusing `list` left an error card on the account page); only CalDAV refuses reads. AI unit conversion (`convertMeasurements` with AI) is not an enrichment and stays open. `caldavSubscriptions.onSyncEvent` is outside `caldav.*` and stays open.
- Only `requestEnrichment` writes optimistically; its `onError` already rereads the status. The admin and flag-off cases of the tRPC table test the guard function, not the handlers, which need a database.
- E2E: a `demo` Playwright project with its own stack (`DEMO_MODE=true`), so CI shards pick it up.
