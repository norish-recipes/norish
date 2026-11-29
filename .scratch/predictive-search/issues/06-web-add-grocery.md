# 06: Completions in the web add-grocery panel

**What to build:** Ghost text and up to three Completion chips under the name field of `apps/web/features/groceries/components/panels/add-grocery-panel.tsx`, as picked on the canvas (`#artboard-WebAddGrocery`): chips under the field showing the name, labelled with the whole fill.

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency. See the spec, "Candidates and order" and "Keyboard (web)".

**Blocked by:** 01, 03, 04

**Status:** done

- [x] **Candidates:** the household's grocery names (ticket 04) for the name part of the text; "2 mi" completes to "2 milk".
- [x] **Keys:** as ticket 05. Enter adds exactly what was typed.
- [x] **Fill only:** a Completion fills the name; amount, unit and store are not copied from old rows.
- [x] **Tests:** jsdom for keys and the amount; E2E: add "milk", clear done, type "mi", →, Enter adds "milk".

## Comments

- The ghost, its accept rule and the Completion buttons live once in `apps/web/components/shared/completion-field.tsx` (`useCompletionField`, `GhostText`, `CompletionButtons`); the Library search uses it too. The overlay copies the input's font and inset, so neither field hard-codes padding.
- Their strings moved from `recipes.dashboard` to `common.completions` (`label`, `fill`) for both fields.
- Grocery buttons show the name ("milk") and are labelled with the fill ("Fill 2 milk"); the Library's still show the fill. They sit right under the field, before recurrence, so Tab reaches them first.
- The E2E picks its own Store and clears with that Store's "Delete done", so it leaves the shared household as it found it. Nothing left undone.
- Review fixes: the → hint is now a bordered key chip (`border-border bg-background`) readable on this field's fill, and the accept key and fit re-check follow ticket 05's fixes. The E2E asserts the ghost shows before → is pressed.
