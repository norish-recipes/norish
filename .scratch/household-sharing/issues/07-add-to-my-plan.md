# 07: Add to my plan

**What to build:** "Add to my plan" on a planned recipe's Share Link. It plans the recipe on the same day and slot in the reader's plan. See the spec, "Saving from a Share Link".

**Blocked by:** 05, 06

**Status:** done (mobile in ticket 12)

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] Under the Everyone policy it plans the original recipe. Otherwise it saves a copy first, through ticket 06's save and reuse.
- [x] The new planned item remembers which planned item it came from (ticket 10 shows the two as one entry).
- [x] Web and mobile.
- [x] **E2E:** a second household adds a shared planned recipe and finds it on that day and slot.

## Comments

- Web done, mobile waits: the app cannot open a Share Link yet; `useSharedCopy` covers Add to plan for that screen.
- One procedure, the existing `shareLinks.save`: `SHARE_TARGETS.plannedRecipe` now saves by planning. It plans the original when `canViewRecipe` allows it (the Everyone policy), else ticket 06's copy (reused by URL or by this link), then plans it through `createCalendarItem`, so the household hears `itemCreated` and CalDAV syncs it like any other entry. A reused entry is answered unannounced.
- `planned_items.source_planned_item_id` (0098), `ON DELETE SET NULL`: the reader's entry outlives the source and only the reference goes (tested). Once per household is decided under the existing household row lock in `createPlannedItemFrom`, not a unique index, because a household merge moves entries whole and two could share a source. Ticket 10 merges the two only while the reference holds.
- Open plan reads `copy: { id, date }`, where `date` is the reader's entry's day now, and opens `/calendar?day=YYYY-MM-DD`. The calendar opens its range around that day and lands there; today and its scroll-back button are unchanged.


### Review round 1 (2026-11-27, range 67c4a7367..5861b6307)

Standards:

- S1 reject: docs and release notes are ticket 11.
- S2 fix: the "is this the reader's own household" check is written again in `planned-items.ts`; use `householdCopy()`.
- S3 fix: the pill's wording and failure message sit in two per-kind maps; one map. `date` is optional on every kind, hence `?? ""`; a planned recipe always has one. `state` wraps `plannedItemCopyState` for nothing.
- S4 reject: `canViewRecipe` chooses original or copy; the create path's own view check is the normal guard, not a second rule.
- S5 reject: importing the calendar's create helper is the reuse that was asked for.

Spec:

- P1 reject: an entry lands on the day the link showed when it was read; a move in the same instant is not followed.
- P2 reject: planning the original under the Everyone policy, with what that means if the policy tightens or the recipe goes, is the spec's choice.
- P3 reject: when a household holds both a remembered copy and a URL match, either is its copy.
- P4 reject: when the recipe goes the source entry becomes a note too and its link is removed, so no page offers Open plan.
- P5 fix: `/calendar?day=` accepts `2026-13-01`; the Today button is missing when the day is far away; the server seeds today's range while the page reads the linked one.
- P6 reject: the deadlock needs two households deleting entries each added from the other in the same instant.

UI pass 2 (simulator and browser, tickets 04-07):

- U1 verify (diagnose): iOS shows no "Share link" in the ⋯ menu of a recipe the reader owns.
- U2 fix: the iOS share sheet shows a link row only for a link made in that session; every current link gets it, as on web.
- U3 fix: Settings → Share links at phone width does not say each row's kind.
- U4 fix: on public pages at phone width the pill can cover the end of the content; leave room to scroll clear of it.
- U5 fix, with P5: Open plan lands on today first and jumps to the day after a second.

Fix round 1 (25e2cb268..c7bf49524): S2, S3, P5, U2-U5 fixed. U1 is not a defect: the pass's iOS user was a Member looking at another member's recipe, which hides Share and Edit by the edit policy (inferred from the logs; the test server was gone). Gates green; E2E add-to-plan, save, planned-recipe and cookbook share links, calendar and offline pass. `first-paint.e2e.ts` "user settings tab draws a date" fails since ticket 04's table rebuild (37ba1463c); fixed separately.

### Re-review of fix round 1 (calendar)

- R1 fix: keeping today in the range of a calendar opened on a far day loads every day in between (a link a year ahead reads 399 days). Load only the linked day's range; the back-to-today control then goes to the plain calendar.
- R2 fix, with R1: a change of `?day=` on a mounted calendar keeps the first range and does not land; the range follows the parameter.
- R3 fix: the iOS share sheet asks for link addresses while offline.
- R4 reject: the offline shell opens `/calendar?day=` on today; Open plan re-reads the copy over the network before it navigates, so that path is never offline.

This is the last fix round inside this ticket; anything further goes to the whole-branch review.

Fix round 2 (790186394, 4f3db2475, 4305b3f8a): R1-R3 fixed. The first-paint regression from ticket 04 is fixed in 1d5e22a68 (the selector only; the date never left the first frame). Gates green; E2E: every calendar spec, `add-to-plan-from-share-link`, `first-paint`, `offline` 97/97, realtime 20/20. Open for Mike: the mobile entry point.

Mobile (2026-11-28): done in ticket 12, where Share Links open in the app.
