# 07: The new Pantry on iPhone

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks from ticket 01 on the iPhone and the Duo.

**Blocked by:** 01, 03, 04, 05

**Status:** done

- [x] The list, the opened food, the add sheet and the "In your pantry" lines in Add to groceries, as ticket 06 does on web.
- [x] The date field uses the system picker the app already has (`DatePicker` from `@expo/ui`, as in `day-strip.tsx`). No new native module or patch.
- [x] Closed and unfolded Duo: clear of the side bar, with the glass page action and the switch where they are now.
- [x] A recipe ranked up for expiring food says why on its Library card (board `IosLibrary`).
- [x] Works offline, and with VoiceOver and large text.
- [x] **Tests:** unit tests for the rows and the sheet; Maestro flows for add with a date, use up, restock and add to groceries; a look in light and dark.

## Comments

- 2026-12-14: the picks are in ticket 01's Comments and on the canvas's sticky note. The entry's button reads "Used". Build from the canvas as published on 2026-12-14.
- 2026-12-14: the device pass the earlier tickets skipped (notification prompt, delivery at 09:00, a tap from a cold start, the switch's layout) is done with this ticket, on Mike's word.
- 2026-12-14: from ticket 06's review: the iPhone list still renders one row per entry (`apps/mobile/src/features/groceries/utils/pantry-rows.ts`); it takes the shared order (`pantryFoods`) here.
- 2026-12-14 (built): as web, the add sheet has a header Add in place of the custom-name row and "no results" card; "Add another" starts off (From your recipes keeps the sheet open). Restock opens the entry's step and waits for Save.
- Off the boards: the Library reason uses web's wording ("Expires tomorrow: Chicken") in place of the description line; amounts read "6×" and are typed in the card row; one card a row at very large text.
- Unticked for the device pass: Duo, offline/VoiceOver/large text, running the four new flows, light and dark, the notification checks. Unseen on a device: the keyboard over the add sheet's amount fields and the calendar's height in the food sheet.
- 2026-12-14 (review fixes): a restock being typed stays when a housemate restocks the same food; Save adds both. Search matches the text as typed, not the food read from it. Amounts under 0.05 keep two digits instead of reading as zero.
- Labels name the food, amount and date on both apps, so two entries of 500 g sound different. Notifications send no title, as iOS already shows the app's name. Amounts read "1 l", like the iPhone's grocery list; web's list writes "1l", so web's Pantry stays.
- Large text (over 1.4×) gives one card a row, puts the amount controls under their label and wraps the "Already in…" lines. The Library grid card keeps its height: its photo gives way to the reason, and its footer may be cut at the largest sizes.
- Next device pass: Run out beside Restock on the folded Duo (about 3 pt to spare on paper), equal card heights across both Duo halves, the Library cards and food sheet at the largest text size, and VoiceOver on a card and its buttons. The Maestro flows were read against the new labels and left as they are, but not run.
- Gatekeeper, 2026-12-14, review of `a1d762c9e..3242fe039`: Standards (Haiku), Spec (Astra) and a device pass (Sonnet) on the iPhone 18 Pro and the Duo simulators: every Maestro flow passed (the five Pantry flows three times each), and the pass found 11 things by looking. 23 findings to fix, in the fix brief: a housemate's restock dropping the local one (web too), the search filtering by the parsed name, tiny amounts shown as "0.0 kg" (web too), entry labels VoiceOver cannot tell apart, the Library reason touching the divider or lost at large text, rows that clip or break mid-word at the largest text sizes, Run out stacked above Restock on the folded Duo, uneven card heights on the unfolded Duo, the calendar hint without a year, plus logic copied between the apps and missing tests.
- Rejected: "Add another" as an extra interaction (it is on board `IosAdd`). Not this ticket: at the largest text size the Add to groceries header overlaps the grabber and cards on Recipes home clip; both were there before and go to Mike in the final report.
- Decided here: the notification is sent without a title, so iOS shows the app's name as board `IosNotification` does. Mike's to veto.
- The device pass could not test a real 09:00 delivery (it shifted the simulator's time zone) and opened the notification from the lock screen, not a banner.
- 2026-12-14 (second review fixes): a restock is a new entry under the add's id and the run-out entry goes, so a queued change can no longer land on a housemate's restock. The food sheet drops a held change whose entry ran out or is gone, and keeps the form on screen until the keyboard is down, so it no longer clips.
- Restock stays on one line: beside "Run out" where it fits, else the card's width with the text shrunk. The unfolded Duo's whole Pantry list reaches to the side bar, as Search's does. A Library grid card's reason gives up lines before the footer does; at the largest text its photo can still shrink to nothing.
- One shared label names a card on both apps: food, amount, how many more, then the date or "Run out", as a list without "·". The iPhone's "In your pantry" lines in Add to groceries use the entry's label; `pantry-add-to-groceries.yaml` now reads "6×, Expires tomorrow".
- Ceilings: two offline changes queued on one entry still guess the second one's version, so if the first is refused the second can match a housemate's version (as before). A 0.28 app that removes a run-out food a housemate has since restocked now removes nothing.
- Next device pass, none of this seen on a device yet: a housemate restocks while the restock form is open with the keyboard up, then Done; the run-out card in French and English on the folded Duo; the search field's edge on the unfolded Duo; a Library grid card with a reason at the largest and default text; VoiceOver on cards; the Pantry Maestro flows.
- 2026-12-14 (third review fixes): an add online shows the entries as the server stored them, a housemate's included, never a blank of them. A food is shown at home or run out, never both; heard out of order, the Pantry is read again. A restock and the entry it replaces arrive as one event.
- An open food stays open, with what was typed, while any entry of it is left, also when a food added offline turns out to be a housemate's. Removing a food a housemate restocked at that moment removes nothing.
- Ceilings: a 0.28 app hears no removal of a replaced entry, so it shows a restocked food twice until its next read. Offline, a contradicted run-out entry is dropped and only the next read confirms it.
- Next device pass: the "Dans les courses" chip on the folded and unfolded Duo (cut inside the card's padding; not seen on a device), and a restock form open while a housemate restocks the same food.
- Gatekeeper, 2026-12-14, closing. Fix 1 (`3242fe039..c88e9478c`, 23 findings) was re-reviewed (Astra) and seen on both simulators: 11 more, all fixed in fix 2 (`b3955e80b..9fa825ab0`) except three rejected: the search finding "2 kg flour" (ticket 04's rule: text that names a food finds it; web does the same), a Library reason over four lines at the largest text (a fixed-height card truncates), and "tomorrow" broken mid-word on the list card at the largest text.
- Fix 2 was re-reviewed on the restock change alone (Astra: 4 findings) and seen on both simulators (all held; one new: the French "Dans les courses" chip overflowing its card). All 5 fixed in fix 3 (`9fa825ab0..b2ca62374`), which has no review or device look of its own: the final whole-branch and cross-model reviews cover the code, and ticket 09's screenshots the chip. Rejected: a French search placeholder that truncates on the folded Duo.
- Device passes: every Pantry Maestro flow passed three times in each of three passes. Not tested: a real 09:00 delivery (the simulator's time zone was shifted), VoiceOver by ear (labels were read from the accessibility tree), fix 3 on a device.
- Exit gate on `b2ca62374` by a separate verifier: `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build`, and in `apps/mobile` `tsc --noEmit` and `test`, all exit 0.
- For Mike, outside this ticket: at the largest text size Recipes home, the Library header and the Add to groceries header overflow or clip, as before this spec.
