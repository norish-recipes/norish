# 14: First external TestFlight build

**What to build:** the account, the App Store Connect record, and the first build sent to Beta App Review. See the spec, "TestFlight".

**Blocked by:** 09, 12, 13

**Status:** ready-for-human

- [ ] Use the existing Individual membership. Mike's company is an eenmanszaak, which Apple enrolls as an individual, so no conversion.
- [ ] Expo account and project. App Store Connect app for `dev.norish.app`, with identifiers for `.share` and `.widgets` and the `group.dev.norish.app` App Group.
- [ ] App Store Connect fields:
  - privacy policy URL (ticket 12)
  - support URL: GitHub Issues
  - feedback email
  - beta description
  - App Privacy: data is collected, because the project runs the Demo Instance. Declare User Content, "Other User Content" and "Photos or Videos", each for App Functionality, not linked to the user and not used for tracking. Declare nothing else: there are no analytics or identifiers, and what goes to a self-hosted server never reaches the project. The app's privacy manifest says the same.
- [ ] Review instance: a normal instance (no `DEMO_MODE`) on Mike's own server, over HTTPS, up whenever a build is in review. The demo refuses account deletion, which App Review checks (guideline 5.1.1(v)).
  - registration off, one plain member account for the reviewer in its own household
  - `reset.sh snapshot` once, then the hourly `reset.sh restore` cron line, so a deleted account comes back
  - its URL appears nowhere public: it has no rate limits and holds the AI key
- [ ] Review notes: the review instance's URL and login, that account deletion is under Settings, and that the server restores itself every hour and signs you out when it does.
- [ ] `eas build --local` then `eas submit`. An internal group tests it first, then the external group goes to review.
