# 07: The new Pantry on iPhone

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks from ticket 01 on the iPhone and the Duo.

**Blocked by:** 01, 03, 04, 05

**Status:** ready-for-agent

- [x] The list, the opened food, the add sheet and the "In your pantry" lines in Add to groceries, as ticket 06 does on web.
- [x] The date field uses the system picker the app already has (`DatePicker` from `@expo/ui`, as in `day-strip.tsx`). No new native module or patch.
- [ ] Closed and unfolded Duo: clear of the side bar, with the glass page action and the switch where they are now.
- [x] A recipe ranked up for expiring food says why on its Library card (board `IosLibrary`).
- [ ] Works offline, and with VoiceOver and large text.
- [ ] **Tests:** unit tests for the rows and the sheet; Maestro flows for add with a date, use up, restock and add to groceries; a look in light and dark.

## Comments

- 2026-12-14: the picks are in ticket 01's Comments and on the canvas's sticky note. The entry's button reads "Used". Build from the canvas as published on 2026-12-14.
- 2026-12-14: the device pass the earlier tickets skipped (notification prompt, delivery at 09:00, a tap from a cold start, the switch's layout) is done with this ticket, on Mike's word.
- 2026-12-14: from ticket 06's review: the iPhone list still renders one row per entry (`apps/mobile/src/features/groceries/utils/pantry-rows.ts`); it takes the shared order (`pantryFoods`) here.
- 2026-12-14 (built): as web, the add sheet has a header Add in place of the custom-name row and "no results" card; "Add another" starts off (From your recipes keeps the sheet open). Restock opens the entry's step and waits for Save.
- Off the boards: the Library reason uses web's wording ("Expires tomorrow: Chicken") in place of the description line; amounts read "6×" and are typed in the card row; one card a row at very large text.
- Unticked for the device pass: Duo, offline/VoiceOver/large text, running the four new flows, light and dark, the notification checks. Unseen on a device: the keyboard over the add sheet's amount fields and the calendar's height in the food sheet.
