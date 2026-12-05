# 04: Docs and release note

**What to build:** the documentation for this spec, written by Terra together with `.scratch/ingredient-lines/issues/06-docs-and-release-note.md`.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] **Release note** in `apps/docs/docs/release-notes/0.28.0-beta.md`, inside the ingredient-lines entry: a recipe's own decimals decide whether "1.000 g" is a thousand; "2x eggs" is 2 eggs; "1,000 g" is 1000 g; French "c. à s." and "c. à c." are spoons. One example each.
- [x] **Docs page** `apps/docs/docs/recipes/creating-and-editing.md`: one short paragraph on how a typed amount is read.
- [ ] `pnpm format` and `pnpm build` in `apps/docs`.

## Comments

- Added amount and unit readings to the ingredient-lines release entry and recipe guide.
- Docs format and build failed on unrelated formatting and broken anchors; their gate remains open.
