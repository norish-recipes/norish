# 06: The new Pantry on web

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks from ticket 01 on desktop and phone width.

**Blocked by:** 01, 03, 04, 05

**Status:** done

- [x] The list, in the spec's order, with every state. The order is a shared helper both apps use.
- [x] The opened food, with everything ticket 01 drew on it, and adding with the fields below the text.
- [x] The lines under "In your pantry" in Add to groceries show the amounts and dates.
- [x] The skeleton, the empty Pantry and "From your recipes" fit the new design.
- [x] A recipe ranked up for expiring food says why on its Library card (board `WebLibrary`).
- [x] Works offline. An expired state isn't only a colour, and everything is reachable by keyboard.
- [x] New strings in every locale.
- [x] **Tests:** component tests and the E2E from the spec's "Testing Decisions".

## Comments

- 2026-12-14: the picks are in ticket 01's Comments and on the canvas's sticky note. The entry's button reads "Used". Build from the canvas as published on 2026-12-14.
- 2026-12-14 (built): Restock (card or panel) opens the entry form filled with the last amount and unit, and its confirm adds at once. The Add panel closes after an add; "From your recipes" inside it keeps it open.
- Deviations: Amount and Unit share a row with the date below at every width (the Panel is narrow); counts use the app's formatter ("6×"). The Library card reads "Expires tomorrow: Chicken", which works for plurals in every locale.
- A date typed offline is covered, but a just-added offline entry opens nothing until it syncs, so E2E throws away a synced expired entry offline. Nothing left undone on web.
