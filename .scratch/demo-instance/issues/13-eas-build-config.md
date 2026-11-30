# 13: EAS build config for TestFlight

**What to build:** what a local App Store build needs in `apps/mobile`. See the spec, "TestFlight".

**Blocked by:** none

**Status:** ready-for-agent

- [x] `apps/mobile/eas.json` with:
  - a `production` profile
  - `cli.appVersionSource: "remote"`
  - `autoIncrement`
  - a `submit.production` block whose ids Mike fills in
- [x] `ios.config.usesNonExemptEncryption: false` in `app.json`.
- [x] A release prebuild carries no Expo dev-launcher strings: no "Expo Dev Launcher" local-network usage string and no `_expo._tcp` Bonjour entry. Keep `NSAllowsLocalNetworking`, which LAN servers need.
- [ ] `eas build --platform ios --profile production --local` produces an `.ipa` that includes the share extension and the widgets.

## Comments

- `eas.json` has only the `production` build profile (autoIncrement) and `submit.production.ios`. Mike fills `appleId`, `ascAppId` (App Store Connect app id) and `appleTeamId`; the `FILL_IN_*` values are rejected by `eas submit`. I added no `projectId` or `owner`: `eas init` writes the projectId.
- The dev-launcher strings come from the `expo-dev-launcher` config plugin (applied through `expo-dev-client`). It writes `_expo._tcp` and the "Expo Dev Launcher" usage string into every prebuild, and adds Expo's own build phase "[Expo Dev Launcher] Strip Local Network Keys for Release", which deletes both from any non-DEBUG build. I changed nothing there: the prebuild plist stays the same for debug, the release app is clean. `__tests__/eas-config.test.ts` pins the phase.
- Introspect (`EAS_BUILD_PROFILE=production npx expo config --type introspect`): `ITSAppUsesNonExemptEncryption: false`, `NSAllowsLocalNetworking: true`, `ExpoWidgetsAppGroupIdentifier: group.dev.norish.app`, entitlement `group.dev.norish.app`; the dev strings are still present there, as the phase removes them at build time.
- The app has no local-network usage string of its own, so a release build has none. Add `NSLocalNetworkUsageDescription` under `ios.infoPlist` if LAN servers must get a prompt reason; the phase keeps a custom one.
- Ids checked: app `dev.norish.app`, widgets `dev.norish.app.widgets`, share `.share` (so `dev.norish.app.share`), all on `group.dev.norish.app`.
- Left unticked: the `.ipa` box needs Apple and Expo accounts and signing (ticket 14). Mike runs, in `apps/mobile`: `eas login`, `eas init`, then `eas build --platform ios --profile production --local` and `eas submit --platform ios --profile production --path <ipa>`, and checks the `.ipa` contains `PlugIns/NorishShare.appex` and the widgets extension.
