# 04: The new Add screen on web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks for the Add panel at desktop and phone width.

**Blocked by:** 01

**Status:** done

- [x] "From your recipes" and the catalogue matches in the Pantry's card style, on the Add panel and under the Pantry's grid.
- [x] A tile's + puts the food on the "to add" list as it is (the tile shows a check); a tap opens the amount, unit and date step, whose Done puts it on the list. A food already kept is offered the same way. Nothing is added until "Add to pantry" in the footer, always shown, greyed while there is nothing to add.
- [x] The "Add another" switch keeps the panel open.
- [x] Works offline, keyboard reachable; new strings in every locale.
- [x] **Tests:** component tests and the Add screen part of the spec's web E2E.

## Comments
- Implementer (2026-12-15): both screens' logic is `usePantryAddScreen(items, locale, rules)` in shared-react (field + to-add list, `toggle`, `stepFor`/`rowStep`/`finish`, `add`); ticket 05 can mount it as is. `usePantryField` only gained `clear`; the iPhone screen is untouched.
- No panel had a second view with a header Back (the food panel's step uses Cancel in its footer), so `Panel` gained a `titleStart` slot, as the board draws it.
- "Add another" is as the iPhone's: `groceries.panel.addAnother`, off on each opening, not remembered. Closing drops the rows without asking, as Add groceries does.
- A kept food typed plain still leaves Add greyed (the field's rule); its tile's + or its step adds it.
- For ticket 06: `ToAddList` renders only `status === "food"` rows; looking and asking rows need drawing. `alreadyKept` is now used by the iPhone alone, for 05 to drop.
- Review of 22f0a88fe..4a71256b9 (Spec: Astra 6.3 medium; Standards: Haiku; screens: gatekeeper). To fix: F1 a typed text Add can't add stays in the field and keeps the panel open; F2 a tap on a tile whose food is on the list opens that row; F3 one sand for the panel's fills, and a visible + under the Pantry's grid; F4 to F8 duplicated food name, icon, date, stock comparison and open handling; F9 Enter during the panel's exit (to verify).
- Rejected: an entry refused for being over the Pantry's limit together with another leaves the list, with the toast every add shows; two Adds before a render (each press renders before the next).
- Fixed in 563b3127c..1f004773b; F9 was real in Chromium, so every closing `Panel` gives up the focus. Exit gates all 0 at 1f004773b. Left for ticket 05's first commit: the date chip writes the short date of the board (22 Dec, 3 Mar 2027), shared by both apps.
