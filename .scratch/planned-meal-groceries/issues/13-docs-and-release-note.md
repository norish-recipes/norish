# 13: Docs and release note

**What to build:** the documentation and the 0.29.0 entry, following `docs/agents/feature-docs.md`.

**Blocked by:** 01-12

**Status:** ready-for-agent

- [x] The new toast needs no docs page; retake screenshots that show an old one.
- [x] `apps/docs/docs/groceries/shopping.md`: adding planned meals, how groceries follow a meal, usuals, several at once, units, Undo and keeping the screen on. Short, with web and iPhone screenshots, English examples.
- [x] Servings per Planned Meal are described where planning is.
- [x] The REST reference shows the new servings field.
- [x] `release-notes/0.29.0.md`: one feature section, the smaller improvements as bullets, and the fix of ticket 02 if the bug was in 0.28.0.
- [ ] Once 0.29.0 is out, #753, #833, #820 and #667 can be closed and D#577 answered. Mike does that, or asks for it.

## Comments

- Shopping documents planned meals, following, usuals, several foods, units, Undo and keeping the screen on.
- The API reference describes servings; the release note covers the feature and improvements since 0.28.0-beta.
- Web screenshots show the meal picker and grocery entry. The old-toast audit and other feature screenshots remain.
- iPhone screenshots remain: the Maestro runner changes simulator settings outside the required device controls.
- Mike will close the GitHub issues after release.
- Screenshots done on 2026-12-28, replacing the two "remain" lines above: web and iPhone pictures are in, and the only old toast (`import-clipboard-prompt.png`) is retaken.
- The three `groceries-clear-*-confirm.png` files stay: the frozen 0.26.1-beta docs use them and the build fails without them.
