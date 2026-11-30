# Predictive search

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-11-25.

- **Vocabulary:** CONTEXT.md's **Completion** (Library & Cookbooks) and **Archived Grocery** (Groceries & Stores).
- **Decisions:** no ADR; archiving is easy to reverse and the glossary explains it.
- **Target Version:** 0.28.0-beta.
- **Tickets:** in `issues/`. Mobile is in scope throughout.
- **Order:** groceries work waits for `.scratch/household-boundary/issues/02-household-things-belong-to-the-household.md`, which moves groceries onto `household_id`. UI tickets wait for the canvas (ticket 01).

## Problem Statement

Typing a recipe search or a grocery name means typing every letter, even for the name the household writes every week. Clearing groceries off the list also throws away the only record of what the household buys, so nothing can offer it back.

## Solution

While typing, Norish offers up to three Completions. Choosing one fills the field and does nothing else.

- **Where:** web Library search, mobile Search, the web add-grocery panel and the mobile add-groceries sheet. Pickers (ingredient picker, store-product ComboBox, cookbook pickers, mini-recipes, admin model picker) are out of scope.
- **Web:** the best Completion that continues the typed text shows as ghost text after it; → at the end of the text accepts it. Up to three Completions show as plain buttons after the field.
- **Mobile:** no ghost text. Search's typing-suggestion rows each get a ↖ fill arrow that fills the row's whole text; the add-groceries sheet shows up to three names in a bar on top of the keyboard (`InputAccessoryView`), where the keyboard's own predictions would be; the name field turns those predictions off.
- **Groceries:** every bulk removal remembers the groceries it deletes as Archived Groceries. Grocery Completions come from every grocery the household still has, on the list or archived.

## Decisions

### Archived Groceries

- **Bulk removals archive.** "Delete done", "Clear all", clearing the list and deleting a Store with its groceries archive every grocery they remove, open or done. Labels in the app stay as they are; the user is not told.
- **Deleting one deletes.** Deleting one grocery is the only hard delete. That is also how a typo is forgotten; otherwise it ages out.
- **No archive UI.** Nobody sees, browses or restores an Archived Grocery.
- **Retention stays per row.** The nightly cleanup (`packages/queue/src/scheduler/old-groceries-cleanup.ts`) deletes every Archived Grocery, and every done, non-recurring grocery on the list, older than `SCHEDULER_CLEANUP_MONTHS`. No new setting.
- **No "hit" tracking.** A name is remembered through the groceries the household still has under it, on the list or archived. How often counts those groceries. An add can merge into an open line of the same name, so it does not always make a grocery of its own. Accepting a Completion is an ordinary add.
- **Their own table.** A bulk removal deletes the groceries and remembers each as an Archived Grocery in its own table: the household, the name and the grocery's dates. The list, pricing and realtime behave as for any delete.

### Matching (`packages/shared`)

One pure function, used by every field. Matching ignores case.

1. **Word start:** one of the candidate's words starts with the whole typed text ("tikka m" and "masala" both find "Chicken tikka masala"). Only this tier can be ghost text.
2. **One slip:** a word's start is one slip from the typed text, from 5 typed letters up, never the first letter ("chikcen" finds "chicken"). Reuse the slip rule in `packages/shared/src/lib/name-slips.ts`.
3. **Inside a word:** the typed text sits inside a word, from 3 typed letters up ("ikka" finds "Tikka").

- The top three across the tiers are offered, higher tiers first.
- **Ghost text** is the best tier-1 Completion. Where one tier-1 candidate continues another ("tikka", "tikka masala"), the shorter one is the ghost text; the longer stays in the list. Otherwise the order below decides.
- **What fills:** the typed characters keep the typed casing; the rest comes from the candidate from the matched word on ("tik" → "tikka masala"). A tier-1 fill is always the typed text as typed plus a suffix; where that cannot hold the candidate is not a tier-1 Completion.
- **Finished words:** a trailing space ends the word, so "tik " does not find "Tikka" and "tikka " finds "tikka masala" and "Tikka-masala" but not "Tikkas"; a finished text matches word starts only. Double spaces stay as typed, and a typed space stands for one separator character of the candidate (a hyphen too); the rest of a longer separator run stays in the suffix ("tikka " → "tikka (masala)").
- **A Completion changes the field:** where the matched word would add nothing to the typed text ("masala" in "Chicken tikka masala"), the whole candidate fills and is never ghost text. Completions with the same fill are offered once, the first in order. Letter minimums count letters and digits, not spaces or punctuation.
- **Stale answers never show:** a Completion shows only while it still matches what is in the field now.

### Candidates and order

- **Recipe search:** top-result titles first, then ingredient, tag and category names. It uses the reads search already makes (`useLibraryList`, `library.suggest`); offline there are none, as mobile typing suggestions today. An ingredient or tag Completion fills text, never a filter chip, and the search runs as if typed.
- **Groceries:** every grocery the household still keeps, however it was added (typed, from a recipe, recurring), names on the list included, open or done. Most often added first, then most recently added; where the same folded name has several spellings, the newest is shown. A recurring grocery is one row, so it counts once.
- **Amount stays:** `useParsedGroceryName` strips the typed amount, so "2 mi" completes the name to "2 milk". Only the name fills; the old row's amount, unit and store are not copied. The Store comes from the store preference as on any add.

### Keyboard (web)

- → at the end of the text accepts the ghost text. Tab always moves focus as usual, into the Completion buttons first: ghost text is hidden from screen readers, so Tab never accepts it.
- Enter submits exactly what was typed, never the ghost text.
- The Completions are plain buttons in tab order. No arrow-key list.

### Design and accessibility

The canvas (https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo, ticket 01) settles the look of all four fields and their accessibility; Mike picked direction A on 2026-11-29. Ghost text is hidden from screen readers, Completions are labelled buttons ("Fill 2 milk"), nothing is announced. iOS has no API for an app's own words in the keyboard's prediction bar, so the mobile grocery names take that row in a bar of our own. Sizes on the canvas are indicative: the app's own components and default sizes win.

## Out of scope

- Completions on an empty field ("usual groceries").
- Pickers and any other field.
- Any UI for Archived Groceries, and a "forget this Completion" action.
- Fuzzy matching beyond one slip.
