# Household sharing: final pass

Run start `232e34ea9`. Whole-branch review of `232e34ea9..fa68e402e` on 2026-11-28 by three read-only reviewers (standards; spec; a cross-model review by the other model family). Docker was down, so they read code only.

## Findings and dispositions

Server and shared code:

- F1 fix: "Add to groceries" on a recipe opened from a shared plan answers "Recipe not found"; line aliases miss the plan grant too.
- F2 fix: the recipe autocomplete in the editor offers shared recipes and writes their name and id into the reader's own recipe; it uses the "use" reach.
- F3 fix: a household rename is announced to the household alone; share partners keep the old name.
- F4 fix: the saved-copy record. A Share Link save ignores a copy saved through a Household Share; deleting a link erases the record so a later save duplicates; the table is named `share_link_copies` but holds both. One record keyed by household and source, surviving its link, with a name that fits.
- F5 fix: removing a recipe from your own cookbook needs "use" of the recipe; it needs only edit of the cookbook.
- F6 fix: a household with only plan entries that merges into a household sharing its plan tells nobody.
- F7 fix: two fixed-window helpers (`consumeFixedWindow`, `incrementWithin`).
- F8 fix: Household Shares bump `version` from a row read earlier; bump in the query as Share Links do.
- F9 fix: invite refusals are found by matching English text; join refusals work another way; one mechanism.
- F10 fix: one expiry policy list under three names; eight exported types nothing uses; `getSharedRecipeMediaCacheControl()` returns a constant; nine comments over two lines; the "busy" error explains a reason.

Clients:

- F11 fix: a shared recipe open on screen survives its share expiring offline.
- F12 fix: the shared-plan signal is handled only on the web calendar screen (so an open recipe page misses it) and twice on mobile; once, app-wide.
- F13 fix: after an Owner leaves, cached rows keep the old household's id and stay as "shared from" it.
- F14 fix: an own calendar entry whose recipe became view-only still offers Share and Duplicate.
- F15 fix: `useCanShareRecipes` says "may" before permissions load.
- F16 fix: "Only your household's admin can accept." and "This invite is from your own household." say "your".

Docs (Terra):

- F17 fix: the release notes' Summary is empty; they say archives hold what the account can view (now: can use) and "can no longer view" for a link's maker (now: use); the pages do not give the share lengths, that time counts from acceptance, that members look and admins act, "Shared with us", saving a copy from a Household Share, or the mobile steps.

Rejected:

- Android has no Save or Add to plan in the header: no header action in the app renders on Android today.
- Screenshots: ticket 11 hands them to Mike.
- One token scheme for Share Links and invites: a link's token is kept so its maker can read it back; an invite's is only hashed.
- One status vocabulary for Share Links and Household Shares: different lifecycles.
- Renaming `recipeSharers` / `planSharers` to the glossary's wording: code identifiers.
- An upgrade note about mobile writes queued under the old `recipes.share*` names: left for Mike to decide.

## Still to run (needs Docker)

Full gates; ticket 12's UI pass on the simulator; the whole E2E suite (`CI=1 TZ=UTC`, four shards, then base-path).

## Fix round (2026-11-28, without Docker)

- Server (`0885166df..0e234306b`): F1-F10 fixed. The "busy" error string is older than the run and was left. Migration 0101 renames `share_link_copies` to `saved_copies`.
- Clients (`0e234306b..5e0beada2`): F11-F16 fixed, plus the rollback of a refused cookbook change and recipe links in text shown only where the reader may view them.
- Docs (`f82604e6f`): F17 fixed; the format check and the docs build pass.
- Ran green at `5e0beada2`: `deps:cycles`, `format:check`, `i18n:check`, `lint`, `typecheck`, `build`, and the web, mobile, shared and shared-react tests.
- Never run since ticket 12's fix round (Docker down): the db, trpc, api, shared-server, auth and queue tests, including the new tests of F1-F4 and F6; every E2E spec; ticket 12's UI pass on the simulator.

## To resume when Docker answers

1. Full gates on HEAD.
2. UI pass for ticket 12 (in-app Share Link screens, "Open in app" in the simulator's Safari, the invite on a signed-out phone) and the unseen ticket 10 iOS fixes. The UI pass builds iOS into one folder and deletes it afterwards.
3. The whole E2E suite with `CI=1 TZ=UTC`: four shards, then base-path with its own build; a failing spec is rerun alone with repeats.
4. Prune `.turbo/cache` by age before the E2E run.
