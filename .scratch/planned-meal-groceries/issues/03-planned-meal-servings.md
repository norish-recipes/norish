# 03: A Planned Meal has servings

**What to build:** the servings of a Planned Meal, stored, read and written, without screens.

**Blocked by:** none

**Status:** done

- [x] A nullable servings column on `planned_items`, by a generated migration. Null reads as the recipe's servings.
- [x] Creating and editing accept servings, positive as a recipe's are; a note refuses them. An edit keeps one version check and one event.
- [x] Every read gives the meal's servings: calendar, today's meals, realtime events and the REST API. Readers that need the recipe's own servings for scaling get them too.
- [x] A Planned Meal added from another household's shared plan, and one opened through a Share Link, keeps its servings.
- [x] The mutations update the cache at once and queue offline, as an edited day does.
- [x] **Tests:** repository, API and mutation tests, including an edit at an old version and offline replay.

## Comments

- Reads answer `servings` (the meal's: its own, else the recipe's) and `recipeServings` (the recipe's). Writes take `servings`, a positive integer; the column stays null until one is sent.
- A shared plan's entries still carry neither (they show no numbers, as before); adding one to the plan copies the meal's own servings. Open for Mike if they should show them.
- A recipe entry that becomes a note loses its servings. REST has create only, no edit. No screens, so no E2E or Maestro.
- `apps/docs/docs/reference/openapi.json` is regenerated (a test compares it).

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium).
- fix: a Share Link to a Planned Meal returns its servings (bug, test first); `applyEdit`'s title/servings patch computed once; one "a note has no servings" message.
- reject: one shared test builder for the 11 fixtures that gained `recipeServings` (pre-existing inline fixture style, one line each); repositories not checking servings > 0 (validation lives at the router, as for title and recipeId).
- ask (Mike): meals read from another household's shared plan still carry no servings, as `listSharedPlanItems` deliberately withheld servings and calories before. Kept as is; adding one to your own plan copies its servings.
