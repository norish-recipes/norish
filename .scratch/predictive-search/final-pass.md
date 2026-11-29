# Predictive search: final pass (2026-11-29)

Tickets 01-10 are done on `rc/0.28.0-beta`, merged from `feat/predictive-search` as `5c133fbb4`, last commit `59a90e593`.

## Checked

- Gates and the whole E2E suite under CI settings (`CI=1 TZ=UTC`, four shards, base-path) at `f4c63c9bd`: all green, 329 + 10 tests.
- After that, two fixes (`830c8a950`, `59a90e593`): gates, mobile `tsc`, and the offline, grocery-completions and library-search-completions specs under CI settings, green.
- Whole-branch review (Opus) and cross-model review (Sol), then one re-review of the fixes.
- Device checks on the iOS Simulator for tickets 07 and 08.

## Not run

- Android on a device (no emulator on this machine).
- The last two fixes on a device: the mobile arrow rule is covered by component tests only.
- Docs screenshots: the list to retake is in ticket 09.

## Open for the maintainer

1. **Mobile names bar (ticket 08).** `InputAccessoryView` is deprecated in RN 0.88 and lint rejects it, so the names are the add sheet's bottom row. It reads as loose text and sits about 28pt above the keyboard. Options: an affordance on the row, `InputAccessoryView` with a one-file lint exception, or `react-native-keyboard-controller`.
2. **Archived Groceries in their own table** instead of an `is_archived` flag (ticket 02).
3. **Older installed clients** lose Delete done until they update; a `groceries.deleteDone` queued before the upgrade is parked. No shim.
4. **Offline add then clear.** A duplicate added offline and cleared offline: on replay the add merges into the existing line, the queued clear is stale and that line survives. Replay does not carry the merged line's id and version forward. Older than this work; wants its own ticket.
5. **Tag field.** Text typed while a Create is saving is wiped when the answer lands (`use-entry-picker.ts`). Older than this work.
6. **`library-selection.e2e.ts:169`** failed once in 544 runs and could not be reproduced in 58.
7. **Web search** makes one extra request per applied text (`library.suggest`); cookbook names are not offered as Completions.
8. **The docs site's own format check** fails on eight release-note files this work did not touch.
