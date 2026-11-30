# 02: Archive import limits

**What to build:** zip-bomb limits on every archive import. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] At most 10,000 entries and 2 GB decompressed per import. These are constants in `packages/shared-server/src/archive/`.
- [ ] Decompressed bytes are counted while extracting, not read from the zip header.
- [ ] Nested zips (`parser.ts`, `tandoor-parser.ts`) count toward the same budget.
- [ ] Paprika's `gunzip` (`paprika-parser.ts`) gets `maxOutputLength`.
- [ ] Past a limit, the import stops with a translated error and keeps nothing half-imported.
- [ ] **Tests:**
  - a zip with too many entries
  - a small zip that inflates past the limit while its header lies about the size
  - a nested bomb
  - a Paprika gzip bomb
  - a normal export still imports
