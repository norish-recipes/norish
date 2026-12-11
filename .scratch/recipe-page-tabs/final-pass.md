# Recipe page tabs: final pass

2026-12-10, branch `rc/0.29.0`, range `eaa1057ab..90aad1b33` (99 commits). All six tickets are done.

## Tickets

| Ticket | Commits |
| --- | --- |
| 01 Section Order and Arrange come out | `33578b4d9`, `a3534050a`, `dd3d91e10` |
| 02 Tabs on both apps | `06edc7c5d`, `092f528d1`, fixes `bc39b4298..ece330e0d` |
| 03 Web sections | `a16d8b105..909f31c88`, fixes `f8631395d..d10cf76c2` |
| 04 Native sections | `6aef39c19..68405e997`, fixes for 03 and 04 `c5969a222..c2d83441f` |
| 05 Header, rating, time bar, nutrition | `209b41383..5f8e99d1b`, fixes `7a0f357f6..ef9988439` |
| 06 Docs, release note, images | `168d16b66`, `b221eaa29..500678f9f` |
| Final fix | `37871ad61..eecde17c9` |

## Final reviews

Standards (Neon low), Spec (Opus high), cross-model (Neon high), and a device check on the simulator. Twelve findings fixed:

- The tab a recipe opens on is pinned, so a recipe that gains or loses a section no longer jumps tabs or loses done steps (`e866abc52`).
- The web time and nutrition bars place their labels only when they can change, and not in a hidden panel (`c85922f28`).
- A shared link on a wide phone shows the phone ingredient controls, from the same rule as the app page (`8ac0ea01f`).
- An Arabic or full-width comma before a lone parenthetical is dropped (`fde433d33`).
- Shared-link pages are keyed by link and recipe (`bbfb74b3d`).
- The unit column is capped at 35% in both apps and never breaks inside a word (`eeb7d4924`, `df9ed8b6a`).
- Native nutrition labels stay unseen until placed (`cf30363da`).
- The tab modules moved from `reader/` to `recipes/` (`37871ad61`); the split-bar label placing is shared (`99cb2e24e`); comments cut to two lines (`54686e0ed`).
- E2E added: Preferences hides Nutrition on the recipe page (`f74f0c8ad`); amounts, units and names line up at 1440 and 390 px (`eecde17c9`).

Rejected: unexporting `hasNutrition`, `hasProvenance`, `hasSource` (the web cards call them); splitting at the CJK list comma `、`; the per-app rating formatter adapters as duplication; a test for the absence of a tick on a done step.

## Verification

At `7019a14f3` (later commits are images, one docs line and this folder): `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build` all exit 0. E2E under `CI=1 TZ=UTC`: 356 passed across four shards, 10 passed on the base path, none failed or flaky. Docs `pnpm format` and `pnpm build` exit 0. On the simulator: the five device checks pass and 11 of 11 Maestro flows pass.

Not run: no separate exit verifier after tickets 02 to 05 (the last writer's gate run stood); the fix rounds for ticket 02 and for 03 and 04 were not re-reviewed on their own (the final reviews covered them). One `test:run` during ticket 01 had seven 5 s timeouts in `shared-server/__tests__/ingredients` under load.

## Open for Mike

1. **Comma rule.** As specified it keeps the commonest shape whole ("basil, roughly chopped", "lime, juiced"): of 523 comma lines on the real set, 287 split, 145 stay whole and 19 split wrongly ("peper, zout"; "organic plain, nonfat Greek yogurt", which now shows in the README's Scale shot). CJK text has no word count for the guard.
2. **Long units.** "tablespoons" and "milliliters" squeeze the name at 390 and 768 px; the unit column is capped at 35% and wraps between words.
3. **Ingredient controls between 768 and about 1000 px** use the compact header, which breaks the letter of "(½, stepper, US) stays on one line".
4. **Nutrition labels**: every label stays readable, under its segment when there is room, wrapping before it would overflow.
5. **Accessibility text sizes on iPhone**: amount and unit sit on a line above the name instead of in columns.
6. **Time bar with an Other time**: Cook's label lands in the middle, not on the right.
7. **Cook bar over the tab switch**: unscrolled on a phone, the floating Cook bar covers the switch (visible in the landing and docs shots).
8. **Timer accessory** at the largest text size overflows its capsule (outside the tickets).
9. **`CONTEXT.md`** still defines Section Order and Arrange in its committed state; the removal sits in the uncommitted edit that also holds the pantry-expiry changes. The deleted, unstaged `.scratch/recipe-page/` was left alone too.
10. **One-tab recipes**: no dev recipe has one tab only, so "no switch" is covered by component tests only.
11. **Naan photo** in the README banner was cropped from the previous landing capture (upscaled about 13%) because the dev uploads lacked it. The banners' phone frames are narrower now, at the iPhone's real aspect ratio.
