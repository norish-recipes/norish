# Demo Instance: final pass

Run of 2026-11-30 to 2026-12-01 on `rc/0.28.0-beta`, `abf798a52..25a1a7f78`, 120 commits, unpushed.

## State

- Done: tickets 01 to 08, 12 and 13. Ticket 13 keeps one unticked box, the `.ipa`, which is ticket 14's build step.
- Not in this run: 09 and 14 (`ready-for-human`); 11 and 15 (blocked by them). Ticket 10's canvas edits, ticket 15, the spec edit and `landing-draft.patch` are still uncommitted in the tree, as another session left them.
- Gates on `25a1a7f78`: `deps:cycles`, `format:check`, `i18n:check`, `lint` (117 warnings, the baseline), `typecheck`, `test`, `build`, `sync-version --check`, docs format and docs build all exit 0.
- E2E under `CI=1 TZ=UTC`: the whole suite ran once on `215b713e7` (339 passed, 2 failed, 1 did not run; base path 10 passed). After the fix in `404d7e3f6` the two failing spec files pass with repeats (15), the nine other upload and archive spec files pass (41), and the `demo` project passes (3). The whole suite was not run again after `215b713e7`.
- Simulator: a Release build against a local demo server. Prefilled login, a refused name change and two refused AI actions each toast once, and a grocery write works.

## Final review findings

Three whole-branch reviewers (Standards, Spec at high effort, cross-model at high effort), then one re-review of the fix round.

Fixed:

- The body cap was sized for one file and refused a valid photo import; it also read the database on every request with a body (`1d57be6b2`, `773035e3c`).
- The image import refused real images under 100 bytes, found by E2E (`404d7e3f6`).
- Tandoor, Paprika and Mela archives were read whole into memory; they now yield one recipe at a time, and a bad recipe is skipped and counted (`698057e35`, `045c812a7`).
- yt-dlp gets a last size check on exit (`99a4def29`).
- One demo predicate with the admin exemption; guards renamed (`552a7baca`).
- The toast link: unmount removed the wrong entry (`c0931c434`); a kept share-inbox import re-toasted (`39983f550`).
- A browser test for an ordinary refused action (`8cae66ac1`, `215b713e7`); shared test helpers (`3e0df0811`, `499a03976`, `26f454539`).
- `calendar-planning.e2e.ts:298` failed on the last day of a 30-day month; the test now finds the neighbouring day from the date (`e4c5eaaf5`).

Rejected:

- Refused CalDAV reads stay silent until the visitor acts. The toast answers an action.
- An embedded video too large for the archive check. Unreachable under the body cap.
- Jobs queued before an instance is switched to demo mode. The hourly restore flushes Valkey.
- A share the mobile inbox keeps is quiet on its first rate-limited attempt. Unchanged from before.
- A handler that toasts without the error adds its own toast beside the demo one. Known limit, logged in ticket 06.

## Decisions made in the run that the spec did not make

- Archives: 100 MB per entry, nested zips opened one level deep, folders not counted (ticket 02).
- yt-dlp: a watcher kills a download whose largest file passes the video limit (ticket 03).
- Demo: `households.join`, `households.transferAdmin` and `householdShares.accept` are refused; a member's Norish archive imports without embedded videos; site auth token reads and the CalDAV sync subscription stay open (ticket 05).
- Rate limit: the socket peer is the last hop, so a direct client's `X-Forwarded-For` is not believed; a demo answer is toasted once in the shared tRPC link (ticket 06).
- Mobile: the app has its own local-network text; `ios.version` is `0.28.0` (ticket 13).

## Open for Mike

1. Archive uploads are capped by the request size limit (a full photo import or a video at the video limit, whichever is larger, plus 1 MB), and a single archive entry by 100 MB. Before this branch an archive of any size was accepted. A refused archive gets a bare 413, not the translated toast.
2. Done (0d5ab51e2): App Privacy is no longer "no data collected". Ticket 14 and the app's privacy manifest declare User Content, "Other User Content" and "Photos or Videos", for App Functionality, not linked and not tracked, because of the Demo Instance.
3. Done (76397fde4): `plugins/with-widgets-privacy.js` gives the widgets extension its own privacy manifest. Checked with a real prebuild in a scratch copy; not checked in a built `.appex`.
4. Ticket 09: the demo dump must hold no CalDAV config, API key or site auth token for the demo account; `TRUSTED_PROXIES` must be set; add `DEMO_MODE: "true"` to the compose `environment:`; run a real `snapshot` and `restore` once on a throwaway stack, since the script was only tested against a fake `docker`.
5. Ticket 14: fill `appleId`, `ascAppId` and `appleTeamId` in `apps/mobile/eas.json`; on the first build check the plist has no `_expo._tcp`, the three bundles show `0.28.0`, and the `.ipa` holds the share extension and the widgets.
6. Docs: no screenshot of the prefilled login; it is best taken from the demo set. The privacy page is not deployed.
7. Outside this run: `calendar.listItems` answers a nonexistent date with a 500; the 0.28.0-beta release notes list fixes to household features that are new in the same release (lines 66 to 72).
8. Not run: `shellcheck` (not installed); the full E2E suite after the last fix round; an `.ipa` build.
