# 06: Docs, release note and AGENTS.md

**What to build:** the 0.28.0-beta release note, its Upgrade note, and the AGENTS.md rule. Terra writes them.

**Blocked by:** 03, 05

**Status:** ready-for-agent

- [x] The backup bullet already in `apps/docs/docs/release-notes/0.28.0-beta.md` ("Back up the database before upgrading…") also says the first start rewrites recipe lines and grocery units stored by old releases. No second backup bullet.
- [x] The release note says:
  - units in old recipes ("EL", "TL", "n. B.") are recognised;
  - ranges are kept;
  - grocery units are translated.

  It links #768.
- [x] `apps/docs/docs/recipes/creating-and-editing.md`, which describes ingredient lines ("200 g spaghetti"), mentions ranges. A screenshot it outdates is listed for Mike.
- [x] AGENTS.md gets one line: text becomes an ingredient line only through `@norish/shared/lib/ingredient-line.ts`.
- [ ] Older release notes and `apps/docs/versioned_docs/` are left alone. `pnpm format` and `pnpm build` pass in `apps/docs`.

## Comments

- Added the release and upgrade notes, recipe guide, AGENTS rule, Heading glossary and archive and ingredient identity ADR corrections.
- Screenshots still needed for a recipe range and Add to Groceries. Docs format and build failed on unrelated formatting and broken anchors; root format check passed.
