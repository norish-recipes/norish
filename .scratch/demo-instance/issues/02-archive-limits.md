# 02: Archive import limits

**What to build:** zip-bomb limits on every archive import. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** done

- [x] At most 10,000 entries and 2 GB decompressed per import. These are constants in `packages/shared-server/src/archive/`.
- [x] Decompressed bytes are counted while extracting, not read from the zip header.
- [x] Nested zips (`parser.ts`, `tandoor-parser.ts`) count toward the same budget.
- [x] Paprika's `gunzip` (`paprika-parser.ts`) gets `maxOutputLength`.
- [x] Past a limit, the import stops with a translated error and keeps nothing half-imported.
- [x] **Tests:**
  - a zip with too many entries
  - a small zip that inflates past the limit while its header lies about the size
  - a nested bomb
  - a Paprika gzip bomb
  - a normal export still imports

## Comments

- `loadArchive` (`archive/limits.ts`) is the only way an upload opens a zip. It inflates every entry once against one budget before anything is written, and recurses into nested `.zip` entries and gunzips `.paprikarecipe` entries with that same budget. The router and `importArchive` both call it.
- Bytes are counted per chunk from `nodeStream` and the stream is paused at the limit, so a lying header changes nothing. The limit is an optional argument only so tests can use small sizes.
- Over the limit, the router returns `code: "ARCHIVE_LIMIT"` and the shared mutation hook shows a translated toast (`navbar.archiveImporter.toasts.tooLarge*`, all locales). The server error string is not shown, because `showError` never displays it.
- Cost: an upload is inflated once for the check, again for the info pass and once more for the import. `norish-copy.ts` opens a zip it just wrote itself and is left alone.
- A malformed Paprika gzip is not a limit error; it stays that recipe's own parse error.

### Review (4001c385b..e4d10574f)

- decision: one piece held in memory is capped by `ARCHIVE_MAX_PIECE_BYTES` (100 MB). After the second review it applies to every entry, and nested zips are opened one level deep only.
- fix: the check could hold about 4 GB (a kept nested zip, a Paprika gunzip) (9e8535ef1); plain entries and deep nesting escaped the cap (87aa60953).
- fix: the check ran twice per upload; the router now hands the checked zip to `importArchive` (0a246b433).
- fix: folders no longer count as entries; the `keep` flag is gone; Paprika is gunzipped under one cap (9e8535ef1).
- fix: `ARCHIVE_LIMIT_CODE` defined once; the test file's eight `as any` casts replaced; mock flag reset in `beforeEach` (0a246b433).
- fix: tests pin the mid-stream stop and nested counting (e4d10574f).
- reject: no dedicated "normal export" test. The parser fixture tests run through `loadArchive`.
- reject: `Buffer.concat` peaks near 200 MB (bounded); duplicate names collapse in JSZip (never inflated); a zero header size (JSZip gives parsers the same empty payload); pako finishes its current chunk after a refusal (one chunk).
- note: a single archive entry over 100 MB is refused, e.g. a large video in a Norish export. With the ticket 01 ask.
- docs: the "Archive too large" toast goes in the release notes with the hardening docs pass after ticket 04.
