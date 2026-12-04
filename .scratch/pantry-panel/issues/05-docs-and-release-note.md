# 05: Docs and release note

**What to build:** the Pantry docs and the 0.28.0-beta release note follow the panel and the new wording.

**Blocked by:** 01, 03, 04

**Status:** done

- [x] The Pantry part of `apps/docs/docs/groceries/shopping.md` says how to take a food out of the Pantry and off the groceries (tap it, Remove, Save) and uses the new words. Keep it minimal.
- [x] Screenshots: the web panel from a running instance, and the iPhone sheet from the real app on the simulator.
- [x] `apps/docs/docs/release-notes/0.28.0-beta.md` gains a short Pantry section, English only.
- [x] Written by Terra (the orchestrate-tickets docs-writer stage), unslopped. Terra can't take screenshots: whoever runs the ticket takes them or lists them for Mike.

## Comments

Review (gatekeeper), commits 3d5083042..1f8995dd1:
- Screenshots taken by a Sonnet subagent (web from a throwaway aiStack spec, iPhone from the Release app on the simulator), 3d5083042.
- fix: docs named one way into the Pantry, left "either row" unnamed, cycled Pantry terms, didn't wrap, split the image pair; release note was compressed (1f8995dd1).
- note: whole-tree prettier --check in apps/docs fails on seven generated files (openapi.json copies, pnpm-lock.yaml), pre-existing and outside CI.
