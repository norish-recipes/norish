# 06: Docs, release note and AGENTS.md

**What to build:** the 0.28.0-beta release note, its Upgrade note, and the AGENTS.md rule. Terra writes them.

**Blocked by:** 03, 05

**Status:** done

- [x] The backup bullet already in `apps/docs/docs/release-notes/0.28.0-beta.md` ("Back up the database before upgrading…") also says the first start rewrites recipe lines and grocery units stored by old releases. No second backup bullet.
- [x] The release note says:
  - units in old recipes ("EL", "TL", "n. B.") are recognised;
  - ranges are kept;
  - grocery units are translated.

  It links #768.
- [x] `apps/docs/docs/recipes/creating-and-editing.md`, which describes ingredient lines ("200 g spaghetti"), mentions ranges. A screenshot it outdates is listed for Mike.
- [x] AGENTS.md gets one line: text becomes an ingredient line only through `@norish/shared/lib/ingredient-line.ts`.
- [x] `pnpm format` and `pnpm build` pass in `apps/docs`. Broken links in older and versioned release notes were corrected.

## Comments

- Added the release and upgrade notes, recipe guide, AGENTS rule, Heading glossary and archive and ingredient identity ADR corrections.
- Screenshots still needed for a recipe range and Add to Groceries. Docs format, docs build and root format check passed.
- Gatekeeper, 2026-12-05: written by Terra in 175012525..94355b8be, reviewed by Haiku (standards) and Opus (spec, every docs example run through the parse). Fixed: the units-map note now says before upgrading, the entry cut to 33 words, the thousands paragraph taken off the guide page, link forms. No screenshot of a range or of Add to Groceries exists yet. Links in the 0.20.0, 0.26.1 and 0.27.0 notes and one frozen 0.27.0 link were repointed after another session's docs trim broke the build.
