# 07: Prefilled demo login on web and mobile

**What to build:** on a Demo Instance, the login form comes prefilled with `demo@norish.dev` / `demodemo` and shows "This demo resets every hour." See the spec, "Login".

**Blocked by:** 05

**Status:** done

- [x] **Web:** the email/password form (`apps/web/features/auth/components/email-password-form.tsx`).
- [x] **Mobile:** `password-form.tsx`, after connecting to the server.
- [x] The line appears in every locale. Nothing changes without the flag.
- [x] **Tests:**
  - a unit test on each form, with and without the flag
  - **E2E:** sign in on a demo instance without typing anything

## Comments

- The credentials are `DEMO_ACCOUNT` in `packages/shared/src/contracts/demo.ts`; the line is `auth.emailPassword.demoNotice`, translated in all 18 locales.
- Web: the login page reads `SERVER_CONFIG.DEMO_MODE` on the server and passes `demo` down to the form, so the first frame is prefilled. The line sits under the button in the form's muted text style.
- Mobile: `PasswordForm` takes `demo` from `config.demoMode` and seeds its state from it. The form only renders after the config has loaded, so it is prefilled on first render. The line shows in Sign in only.
- E2E: the demo fixture's `MEMBER` is now `demo@norish.dev` / `demodemo`, the shared account the refusals spec already used.

### Review (bf0cdd643..caca8d548)

- fix: the `callbackUrl` comment in the web login page sits on its prop again (abb571dd3).
- fix: a screen-level test covers the line that hands `demoMode` to the mobile form (caca8d548).
- correction to the notes above: before this ticket the refusals spec signed in as `demo-member@norish.test`; the fixture's member is `demo@norish.dev` only since this ticket.
- reject: mobile Sign up keeps the demo credentials. Registration is off on the demo, and the form already carried fields across modes.
- reject: the prefill expression and its tests repeat on web and mobile (each app owns its form state; the credentials are one constant); Dutch "gereset" is common usage.
- not run: no simulator pass in this ticket; the device check is in the final pass.
