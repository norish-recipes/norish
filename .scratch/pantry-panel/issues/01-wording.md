# 01: In groceries, Added to groceries, Add to pantry

**What to build:** the copy changes from the spec's "Wording", on web and iPhone, in every locale. See the spec, "Solution".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The mark reads **In groceries** (`groceries.pantry.onTheList`), on pantry rows and anywhere else the key shows.
- [ ] The toast after the cart button reads **Added to groceries** (`groceries.pantry.putOnTheListToast`). Undo stays.
- [ ] "We keep this" in the add-to-groceries panel reads **Add to pantry** on web (`apps/web/components/Panel/consumers/mini-groceries.tsx`) and iPhone (`apps/mobile/src/features/recipes/components/grocery-line-row.tsx`). Its icon stays.
- [ ] "Items you have at home." (`groceries.pantry.hint`) is gone from both Pantry screens, and so is its key.
- [ ] Every locale under `packages/i18n/src/messages/*/groceries.json` is translated, not left in English; the locale keys test passes.
- [ ] Code identifiers keep their names (ADR-0036).
- [ ] **Tests:** the specs and flows that look for the old strings follow: `pantry.e2e.ts`, `offline.e2e.ts`, `mini-groceries-pantry.test.tsx`, and the Maestro pantry flows.
