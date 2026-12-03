# Pantry panel

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-03. The design is row E of the [pantry canvas](https://claude.ai/artifact/SrZXhiUopScDpjU1SNC3uC). The vocabulary is CONTEXT.md's **Pantry**, **Pantry Ingredient** and **Grocery**. The Pantry entry now says a kept food is _in groceries_ while a Grocery of it is still to buy, which replaces _on the list_. Nothing here is expensive to reverse, so there is no ADR. Target Version: 0.28.0-beta. The tickets are in `issues/`.

## Problem Statement

You can't see how to take a food out of the Pantry. On iPhone, tapping a food opens a sheet with an "In your pantry" switch and Save, and that's the only way to remove it. On web, the row opens the full Ingredient panel: name, icon, parent, spellings, nutrition, Delete and Merge. Its Pantry switch also waits for Save. That's a lot to wade through just to say "we don't keep this anymore". The two apps also open different things for the same tap.

The wording reads strangely too. The mark is "On the list", the toast says "{name} is on the list", and the add-to-groceries panel offers "We keep this", which doesn't say what it does.

A food that's in groceries can't be taken off the list from the Pantry either. The panel shows a chip and nothing else.

## Solution

Tapping a pantry food opens the same simple panel on both apps:

- **Title:** the food's name.
- **In your pantry · Remove.** After Remove, the row reads **Not in your pantry · Add**.
- **In groceries · Remove**, or **Not in groceries · Add** when no line is still to buy.
- **Save** applies both rows and closes the panel. Close throws the changes away. Save does nothing until something has changed.

Remove and Add only change what the panel shows; nothing happens until Save.

On web, the panel is an ordinary Norish `Panel`. It has no section headings: two lines, each with its text and one button, and Save in the footer. Remove, Add and Save are the same size. Remove is the shared `ActionButton` `remove` (danger-soft, ×) and Save is `save`. On iPhone, it's today's food sheet: the switch becomes the same Remove/Add, Save stays the written header action, and the Groceries row is always shown.

**What Save does to groceries.** Remove deletes every unchecked Grocery that matches the food, under the rule the mark already uses (`groceryOnTheList`: the same food, or the same name when a line has no food yet). So "olive oil" typed and "olijfolie" from a recipe both go. A repeating line is deleted the way deleting it from the list deletes it (Mike: "just remove it, it's fine"). Add puts one grocery on the list, the way the row's cart button does (`usePutOnTheList`). The Pantry can't hold a food twice already (`uq_pantry_ingredients_household_ingredient`), so nothing new is needed there.

**Wording, both apps, every locale:**

- The mark: "On the list" → **In groceries** (`groceries.pantry.onTheList`).
- The toast: "{name} is on the list" → **Added to groceries** (`groceries.pantry.putOnTheListToast`).
- The add-to-groceries action "We keep this" → **Add to pantry** (`groceries.panel.weKeepThis`, or reuse `groceries.pantry.add`).
- The line under the Pantry's search field ("Items you have at home.", `groceries.pantry.hint`) goes away.

Code identifiers keep their names (`groceryOnTheList`, `useOnTheList`, `usePutOnTheList`; ADR-0036). Only what people read changes.

**The web Ingredient panel loses its Pantry section** (`PantryRow`: the switch, its draft and the mark). The full food sheet on iPhone never had one. A food is added to the Pantry from the Pantry's field, from **From your recipes**, or with **Add to pantry** when adding a recipe to groceries.

## User Stories

1. As a household member, I want to tap a food in the Pantry and see plainly whether we keep it and whether it's in groceries, so that I know where it stands.
2. As a household member, I want to remove a food from the Pantry from that panel, so that I don't have to find a switch.
3. As a household member, I want removing to wait for Save, so that one mistaken tap doesn't change our pantry.
4. As a household member, I want to take a food off the groceries from the same panel, so that I don't have to go to the list and find every line of it.
5. As a household member, I want to put a food on the groceries from the panel as well as from the row's cart button.
6. As a household member, I want the panel to look and work the same on web and on my iPhone.
7. As a household member, I want the mark to say "In groceries" and the toast "Added to groceries", so that the words say what happened.
8. As a household member adding a recipe to groceries, I want "Add to pantry" instead of "We keep this", so that I know what the button does.

## Implementation Decisions

- **Shared logic** lives in `packages/shared-react/src/groceries` (CONTRIBUTING.md, "App architecture"): one hook for the panel's draft (`keep`, `inGroceries`, `dirty`, `save`) that both apps render. `save` calls `removePantryIngredient`, `deleteGroceries` and the put-on-the-list path; it doesn't add new mutations.
- **Matching lines:** a sibling of `groceryOnTheList` in `@norish/shared/lib/pantry` that returns every matching unchecked Grocery instead of the first, so the mark and Remove can't disagree.
- **iPhone:** `apps/mobile/src/features/groceries/screens/food-screen.tsx` stays the route, and only its body changes. It still closes itself when a housemate takes the food out, and Save must not close it twice (`savingRef`).
- **Web:** a new small panel beside `apps/web/features/groceries/pantry-screen.tsx` replaces the `IngredientPanel` that pantry rows open today. `IngredientPanel` keeps opening from Settings and from a recipe's nutrition, without `PantryRow`.
- **Offline (assumption, flagged):** the panel reads only the cached Pantry and groceries, so on web a row can open offline and "A food's details open when you're back online." (`groceries.pantry.offlineDetails`) goes away. Save queues like any pantry or grocery change. A row added offline that hasn't synced yet still opens nothing until it syncs.

## Testing Decisions

A good test drives the panel the way a member does and asserts what they see or what the server then holds.

1. **Unit:** the matching-lines helper next to `groceryOnTheList`'s tests: the same food, a typed line with no food, a checked line that never counts, and two lines of one food both returned.
2. **Web E2E** (`apps/web/__tests__/e2e/ai/pantry.e2e.ts`): open a kept food from the Pantry, Remove the pantry row, Save, and the food leaves the Pantry. Open a food that's in groceries, Remove the groceries row, Save, and every unchecked line of it is gone from the list. Close after Remove changes nothing. The offline project's pantry tests follow the copy and the offline-open change (`apps/web/__tests__/e2e/offline/offline.e2e.ts`).
3. **Web component test:** `mini-groceries-pantry.test.tsx` follows "Add to pantry".
4. **iPhone:** the Maestro flow `apps/mobile/maestro/pantry-filter-remove.yaml` follows Remove + Save, and it's run on the simulator.

## Out of Scope

- One line per food on the grocery list: adds keep merging only by name, unit, recipe and repeat (`planAdds`).
- Renaming or editing a food from the Pantry; that stays in Settings → Ingredients.
- Removing from a pantry row directly (a trash icon, a swipe or a menu). Rows A, C and D on the canvas were rejected.
- A confirm on Remove: Save is the guard.

## Further Notes

- This reverses the 2026-10-05 pantry-page spec's "In your pantry switch, one step deeper" (`.scratch/pantry-page/spec.md`).
- Phone screenshots in the docs are taken from the real app on the simulator.
