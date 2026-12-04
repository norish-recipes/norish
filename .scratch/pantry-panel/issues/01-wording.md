# 01: In groceries, Added to groceries, Add to pantry

**What to build:** the copy changes from the spec's "Wording", on web and iPhone, in every locale. See the spec, "Solution".

**Blocked by:** none

**Status:** done

- [x] The mark reads **In groceries** (`groceries.pantry.onTheList`), on pantry rows and anywhere else the key shows.
- [x] The toast after the cart button reads **Added to groceries** (`groceries.pantry.putOnTheListToast`). Undo stays.
- [x] "We keep this" in the add-to-groceries panel reads **Add to pantry** on web (`apps/web/components/Panel/consumers/mini-groceries.tsx`) and iPhone (`apps/mobile/src/features/recipes/components/grocery-line-row.tsx`). Its icon stays.
- [x] "Items you have at home." (`groceries.pantry.hint`) is gone from both Pantry screens, and so is its key.
- [x] Every locale under `packages/i18n/src/messages/*/groceries.json` is translated, not left in English; the locale keys test passes.
- [x] Code identifiers keep their names (ADR-0036).
- [x] **Tests:** the specs and flows that look for the old strings follow: `pantry.e2e.ts`, `offline.e2e.ts`, `mini-groceries-pantry.test.tsx`, and the Maestro pantry flows.

## Comments

- "Add to pantry" reuses `groceries.pantry.add` (already translated in every locale); `groceries.panel.weKeepThis` and `groceries.pantry.hint` are deleted.
- The toast no longer takes `{name}` ("Added to groceries"), so both apps stopped passing it.
- The mini-groceries unit test's next-intl mock now prefixes `pantry.` for the `groceries.pantry` namespace, since another panel button also resolves to `add`.
- The Maestro pantry flows use test IDs only, so none looked for the old strings and none changed.
- Doc checkboxes for the docs writer: none found in the ticket.

Review (gatekeeper), commits ca94e40a6..0927777bb:
- fix: put + success toast duplicated across web and iPhone → `usePutOnTheList` returns `put` and `putAndTell` (a95bce184).
- fix: German mark "In der Einkaufsliste" → "Auf der Einkaufsliste" (0927777bb).
- reject: 11-line header comment in pantry.e2e.ts is pre-existing; the diff only edited one line.
- reject: docs not updated; ticket 05 owns them.
- 2026-12-04, Mike: no toast when a food goes on the groceries, from the cart button or the panel; the UI reflects it. Toast and its key removed.
