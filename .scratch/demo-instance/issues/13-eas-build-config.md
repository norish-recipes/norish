# 13: EAS build config for TestFlight

**What to build:** what a local App Store build needs in `apps/mobile`. See the spec, "TestFlight".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `apps/mobile/eas.json` with:
  - a `production` profile
  - `cli.appVersionSource: "remote"`
  - `autoIncrement`
  - a `submit.production` block whose ids Mike fills in
- [ ] `ios.config.usesNonExemptEncryption: false` in `app.json`.
- [ ] A release prebuild carries no Expo dev-launcher strings: no "Expo Dev Launcher" local-network usage string and no `_expo._tcp` Bonjour entry. Keep `NSAllowsLocalNetworking`, which LAN servers need.
- [ ] `eas build --platform ios --profile production --local` produces an `.ipa` that includes the share extension and the widgets.
