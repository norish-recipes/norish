# Recipe page: final pass (2026-12-10)

Tickets 01-09 are done on `rc/0.29.0`, commits `097dafbcd..8c74a0690` (177 commits, 228 files), unpushed. `.scratch/tabular-view/` is dropped and left untracked.

## Checked

- Gates (`lint`, `typecheck`, `test:run`, `build`, `format:check`, `deps:cycles`, mobile `tsc`) and the whole E2E suite under CI settings (`CI=1 TZ=UTC`, four shards, base-path) at `a7c525638`: all green, 358 + 10 tests.
- After that, one fix (`b9e136dc9`): the gates and the nine specs that write a Device Preference, 106 tests, green.
- Per-ticket reviews by Neon (Standards and Spec), then a whole-branch pass: Spec (Opus), cross-model (Neon), Standards (Neon), client state (Neon), and one re-review of the fix rounds.
- iOS Simulator (iPhone 18 Pro) for tickets 04, 06, 08 and the final fixes: the recipe Maestro flows, light and dark, the largest text size, Arabic.
- A local Release build of `8c74a0690` is on the maintainer's iPhone (0.29.0 build 1, over 0.28.0 build 7).

## Not run

- Android on a device.
- The whole E2E suite after `b9e136dc9`.
- Node 26.13.1 (`.nvmrc`): every run used 26.11.1, the version installed.
- The time bar and the step ingredients line in Arabic on a device.
- VoiceOver on the Arrange sheet. `DragList` has no reorder action, as in the recipe editor.

## Decided without the maintainer

1. **Arrange saves on Save.** The panel and sheet edit a draft the page behind follows. Save writes only what changed, closing drops it, Reset sets the default order with every section shown.
2. **Shared links** always use the default order. A signed-in reader's Hidden Items apply there, a change made there lasts for the visit, and Rating and Cookbooks are never drawn.
3. **The author** shows once, in the Source section. The chip on the desktop photo is gone.
4. **A narrow desktop window** arranges one list and stores it in the desktop block.
5. **The Nutrition bar's labels** sit in a row under the bar, not at each segment, so a 0 g nutrient draws no segment and nothing overflows a narrow phone.
6. **All-zero macros with no calories** count as nothing stored, so the worked-out total and the estimator run for those recipes.
7. **In the iOS app Arrange page is absent** on a server older than 0.29.0 and until the server version is known.
8. **The native loading placeholder** stays one generic card.
9. **Docs** are one short section in Creating and editing recipes plus the release note, because the recipe-page and preferences pages were deleted in `cb1bb2f87`. ADR-0023 was rewritten in place.

## Open for the maintainer

1. **Images outside the docs still show the old recipe page:** `.github/assets/readme/hero.png` and `duo.png`, and `apps/landing/assets/screenshots/` `recipe-web-*`, `recipe-mobile-*`, `recipe-mobile-down-*`, `cooking-mobile-*`.
2. **Shared links show no Recipe Provenance:** `PublicRecipeViewDTO` carries no origin fields. Older than this work.
3. **A second recipe created with an already used source URL** returned an id `recipes.get` could not find. Seen once while seeding, not looked into.
4. **The library's grid cards** cut off their footer pills at the largest text size.
5. **At the largest text size** the step numeral stops at 1.5x and is smaller than the text; a long unit word can still split.
6. **The dev database** kept a 5-star rating on "Steak Bowls" and a "Weeknight dinners" cookbook from the docs screenshots.
7. **`.turbo/cache`** is 130 GB.
8. **Commit `7f333d429`** alone has two failing tests; the next commit fixes them.
