# 07: Prefilled demo login on web and mobile

**What to build:** on a Demo Instance, the login form comes prefilled with `demo@norish.dev` / `demodemo` and shows "This demo resets every hour." See the spec, "Login".

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] **Web:** the email/password form (`apps/web/features/auth/components/email-password-form.tsx`).
- [ ] **Mobile:** `password-form.tsx`, after connecting to the server.
- [ ] The line appears in every locale. Nothing changes without the flag.
- [ ] **Tests:**
  - a unit test on each form, with and without the flag
  - **E2E:** sign in on a demo instance without typing anything
