# 03: A Planned Meal has servings

**What to build:** the servings of a Planned Meal, stored, read and written, without screens.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] A nullable servings column on `planned_items`, by a generated migration. Null reads as the recipe's servings.
- [ ] Creating and editing accept servings, positive as a recipe's are; a note refuses them. An edit keeps one version check and one event.
- [ ] Every read gives the meal's servings: calendar, today's meals, realtime events and the REST API. Readers that need the recipe's own servings for scaling get them too.
- [ ] A Planned Meal added from another household's shared plan, and one opened through a Share Link, keeps its servings.
- [ ] The mutations update the cache at once and queue offline, as an edited day does.
- [ ] **Tests:** repository, API and mutation tests, including an edit at an old version and offline replay.
