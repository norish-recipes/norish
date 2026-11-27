# 07: Add to my plan

**What to build:** "Add to my plan" on a planned recipe's Share Link. It plans the recipe on the same day and slot in the reader's plan. See the spec, "Saving from a Share Link".

**Blocked by:** 05, 06

**Status:** done on the server and web; the mobile checkbox waits on Mike (how a Share Link opens in the app)

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] Under the Everyone policy it plans the original recipe. Otherwise it saves a copy first, through ticket 06's save and reuse.
- [x] The new planned item remembers which planned item it came from (ticket 10 shows the two as one entry).
- [ ] Web and mobile.
- [x] **E2E:** a second household adds a shared planned recipe and finds it on that day and slot.

## Comments

- Web done, mobile waits: the app cannot open a Share Link yet; `useSharedCopy` covers Add to plan for that screen.
- One procedure, the existing `shareLinks.save`: `SHARE_TARGETS.plannedRecipe` now saves by planning. It plans the original when `canViewRecipe` allows it (the Everyone policy), else ticket 06's copy (reused by URL or by this link), then plans it through `createCalendarItem`, so the household hears `itemCreated` and CalDAV syncs it like any other entry. A reused entry is answered unannounced.
- `planned_items.source_planned_item_id` (0098), `ON DELETE SET NULL`: the reader's entry outlives the source and only the reference goes (tested). Once per household is decided under the existing household row lock in `createPlannedItemFrom`, not a unique index, because a household merge moves entries whole and two could share a source. Ticket 10 merges the two only while the reference holds.
- Open plan reads `copy: { id, date }`, where `date` is the reader's entry's day now, and opens `/calendar?day=YYYY-MM-DD`. The calendar opens its range around that day and lands there; today and its scroll-back button are unchanged.

