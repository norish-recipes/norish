# 06: The new Pantry on web

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks from ticket 01 on desktop and phone width.

**Blocked by:** 01, 03, 04, 05

**Status:** ready-for-agent

- [ ] The list, in the spec's order, with every state. The order is a shared helper both apps use.
- [ ] The opened food, with everything ticket 01 drew on it, and adding with the fields below the text.
- [ ] The lines under "In your pantry" in Add to groceries show the amounts and dates.
- [ ] The skeleton, the empty Pantry and "From your recipes" fit the new design.
- [ ] A recipe ranked up for expiring food says why on its Library card (board `WebLibrary`).
- [ ] Works offline. An expired state isn't only a colour, and everything is reachable by keyboard.
- [ ] New strings in every locale.
- [ ] **Tests:** component tests and the E2E from the spec's "Testing Decisions".

## Comments

- 2026-12-14: the picks are in ticket 01's Comments and on the canvas's sticky note. The entry's button reads "Used". Build from the canvas as published on 2026-12-14.
