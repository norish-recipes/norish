# 07: Prefilled demo login on web and mobile

**What to build:** on a Demo Instance, the login form comes prefilled with `demo@norish.dev` / `demodemo` and shows "This demo resets every hour." See the spec, "Login".

**Blocked by:** 05

**Status:** ready-for-agent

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
