# 13: EAS build config for TestFlight

**What to build:** what a local App Store build needs in `apps/mobile`. See the spec, "TestFlight".

**Blocked by:** none

**Status:** done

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

### Review (5122e58c9..d0d08492d)

- fix: the first round's claim was wrong. Expo's strip phase runs before the plist is generated, and an existing Release build still carried both dev-launcher entries. `plugins/with-local-network.js` now removes `_expo._tcp` for the `production` profile and sets Norish's own local-network text on every build (26fc5b6ab).
- fix: `0.28.0-beta` reached iOS as the marketing version, which Apple rejects. `ios.version` is `0.28.0`, written and checked by `sync-version.mjs`; Settings still shows `0.28.0-beta` (1a13b3f63, d0d08492d).
- fix: the app's privacy manifest declares app-group defaults (81b53762b); the unused Face ID string is off (5f83fe27b); tests evaluate the real config (26fc5b6ab, 54f77c183).
- fix: the widgets extension had no privacy manifest though it reads the App Group's defaults. `plugins/with-widgets-privacy.js` writes one into the target expo-widgets generates and adds it to that target's resources (76397fde4). The share extension calls no required-reason API and needs none.
- reject: a local Release prebuild without the `production` profile keeps `_expo._tcp`. The App Store build uses the profile.
- reject: the `FILL_IN_*` placeholders are unguarded. `eas submit` rejects them.
- unticked: the `.ipa` box. It needs Mike's Apple and Expo accounts and signing, and is the build step of ticket 14. On that build, check the plist has no `_expo._tcp`, the three bundles show `0.28.0`, and the `.ipa` holds the share extension and the widgets.
