# 10: Shared meal plan

**What to build:** A meal plan Household Share shows the sharing household's plan read-only in the receiving calendar on web and mobile. See the spec, "Household Shares".

**Blocked by:** 07, 08

**Status:** done

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **Read:** the calendar read for a range also returns, read-only, the planned items of households with a live meal plan share to the reader's household, notes included, each marked with its household.
- [x] **Recipes:** a planned recipe from a shared plan opens read-only even without a recipe share, with "Save to my recipes" and "Add to my plan".
- [x] **One entry:** a reader's planned item that came from a shared one (ticket 07) shows with it as one entry marked "you and the Smiths".
- [x] **Read-only:** shared entries can't be moved, edited or deleted.
- [x] **Presentation:** as the canvas decided, layered or switched, on web and mobile.
- [x] **Realtime:** the sharing household's plan changes reach the receiving calendar live, and an ended share removes them.
- [x] **E2E:** a shared plan entry shows in the receiving calendar, opens its recipe, and goes when the share ends.

## Comments

- Read: `calendar.listItems` takes `plan` (omitted = own; `"all"`; `{ householdId }`), decided by `planHouseholds` in `packages/shared/src/lib/shared-plan.ts` against one `getHouseholdsSharingWith(…, "mealPlan")` read; every entry now carries `householdId` and `sourcePlannedItemId`. A shared entry has no user, servings, calories or source, and a picture/recipe id only for the sharer's own recipe (no passing on). `permissions.get` adds `planSharers`.
- Recipes: `recipeViewCondition`/`sharedPlanRecipeIds` (recipes repo) open a sharer's own recipe while an entry on its plan names it; `recipeAccess`, the media routes, line readings and line aliases use it; Library and search keep the policy's condition.
- Add to plan from a shared entry: `householdShares.copy/save` take kind `plannedRecipe`; `planFromEntry` (Share Link's `plannedRecipe` rule, extracted) plans the original when usable, else saves the copy as `HOUSEHOLD_SHARE`; the entry reaches the recipe page as `?entry=` (web) / `entry` param (mobile).
- One entry: `planEntries` (shared-react) joins an own entry with its source only while day and slot match; once the source moves they are two again.
- Realtime: the sharing household's plan events cross as the content-free `calendar.sharedPlanChanged`, which rereads the ranges of plans showing it; own echoes land only in ranges of plans holding the own plan. Ends, expiries and household changes go through `forgetUnviewable`, which now also strips other households' entries from every calendar range and drops ranges of a plan not shared now.
- Deviations: the plan selection lives in memory for the app's run, keyed by household (a full load opens the own plan, so the web seed always matches its key). The web toggle floats below the bar rather than sitting in the page flow, since the timeline is long and the app shell's `overflow-x-hidden` rules out sticky. Mobile draws no title on the calendar (canvas).
- Not seen on a device or in a real browser outside the E2E; mobile is typechecked and unit-tested only.

### Review round 1 (2026-11-28, range ae588bda0..f2985e8ee)

Standards:

- S1 fix: the calendar mutations carry their own "is this another household's entry" check (`isForeign`) beside `selectEntryRights`, and it lets a write through while unknown; components compose open, drag, drop and add each for themselves.
- S2 fix: the "You and the Smiths" chip and the plan choice label are written for web and for mobile.
- S3 fix: the plan-entry view of a recipe sits beside the reach machinery as a second source of truth.
- S4 fix: `forgetSharedEntries` repeats the range filtering and parses query keys by hand, twice; `entry ?? ""` passes a fake id.
- S5 reject: the `CASE WHEN` expression in `planned-items.ts` references schema columns inside a builder query, as the file already does.
- S6 fix: comments over two lines.

Server:

- P1 fix: deleting or renaming a recipe in the sharing household does not refresh the receiving calendar. Rejected for the scheduled cleanup of old days.
- P2 fix: a reader's own entries always carry the id of the entry they came from; the server says only which household an entry is joined with, and only while the source is visible on the same day and slot.
- P3 reject: the plan grant reaching API-key reads (they show what the app shows) and the recipe's own notes (recipe content).
- P4 fix: shared entries carry created and updated times.
- P5 fix (bug): a note that links a recipe grants the receiving household that recipe; only an entry planned as a recipe does.
- P6 fix: under the Everyone policy a shared entry naming a third household's recipe loses its link although the reader can open it; and no entry may carry the title or image of a recipe the reader could not otherwise see.
- P7 reject: a read or save that began an instant before the share ended.
- P8 reject: media a browser cached while it was entitled to it.
- P9 fix: recipes visible only through a plan entry feed the Library's pantry-filter preparation; `lineReadings` checks access twice.
- P10 verify: events buffered before the upgrade fail the new payload check on replay and are dropped silently.

Client state:

- C1 fix (bug): the cleanup keeps every recipe of a household that still shares its plan, so an ended recipe share leaves its recipes cached; a recipe page stays after its plan entry is deleted.
- C2 fix: Open plan opens the calendar on the last selected plan, where the new entry is not shown.
- C3 fix: the mutation guard cannot find an entry outside the reader's own ranges; mobile's planned item screen has no rights check.

UI pass 5 (simulator and browser):

- U1 fix: iOS keeps the floating "Plan recipe" button on the other household's plan.
- U2 verify: an invite held across sign-in was lost after a wrong-password retry (seen once).
- U3 fix: on iOS "Save" stays "Save" after Add to plan made a copy.
- U4 fix: the web plan toggle floats over the calendar's content.
- U5 fix: shared entries on web cannot be reached by keyboard.
- U6 verify: on iOS, Back from a shared entry's recipe lands on Recipes, not the calendar; match own entries.
- U7 fix: "Back to library" on a recipe that is not in the Library; a read-only cookbook's search field says "Search or add recipe…".

Fix round 1, server (4e095c7ac..014e6ac38): S3, P1, P2, P4-P6, P9 fixed; P10 confirmed and fixed (a replayed event the server cannot read ends the replay so the client rereads). An own entry carries `joinedHouseholdId`, never a source id. `recipeAccessOf` is the one by-id answer; a plan-only recipe opens by id and lists nowhere. Fix round 1, clients (014e6ac38..53e911024): S1, S2, S4, S6, C1-C3, U1, U3-U5, U7 fixed. U2 was real: a session re-read replaced the sign-in screen with the loader and dropped the held invite. U6 needs no change: own entries open under the Recipes tab too. The plan toggle sits on a sticky band; the app shell's `overflow-x-hidden` became `overflow-x-clip`. Gates green; E2E: calendar and share specs 11/11, offline 20/20, realtime 19/20 (the known "revoked session" test).

### Re-review of fix round 1

Server:

- R1 reject: an entry added through a planned recipe Share Link joins its source once that household shares its plan; the spec asks exactly that.
- R2 fix (bug): deleting a joined entry leaves the shared entry it stood for hidden until a reread.
- R3 fix: under the Everyone policy a shared note still carries the id of a recipe it links.
- R4 reject: a combined read can miss both entries when a second member adds between its two queries; the add's own event lands the entry right after.
- R5 fix: the reread announcements after a recipe delete and an image generation are awaited and can delay or fail a write that succeeded.

Clients:

- R6 fix: on desktop, after a window resize, Back to today puts the day under the toggle's band (`scrollPaddingStart` missing; the margin is measured before the timeline exists).
- R7 fix: in the installed web app at phone width the band counts the safe area twice.

This is the last fix round inside this ticket; anything further goes to the whole-branch review.

Fix round 2 (c6942a982..80bda705b): R2, R3, R5, R6, R7 fixed. Gates green; E2E: shared meal plan, calendar, add to plan and first paint 43/43, realtime 20/20 (the "revoked session" test was a test race, fixed in a0b04a800: 60 of 60 under load). Not seen on a device after the fixes: the iOS plan switch with "Plan recipe" hidden on the other plan, and dragging an own entry on iOS.
