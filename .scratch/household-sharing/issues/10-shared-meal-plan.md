# 10: Shared meal plan

**What to build:** A meal plan Household Share shows the sharing household's plan read-only in the receiving calendar on web and mobile. See the spec, "Household Shares".

**Blocked by:** 07, 08

**Status:** ready-for-agent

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
