# 09: Your usuals

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** foods the household often writes down, offered before anything is typed.

**Blocked by:** 00

**Status:** done

- [x] Add with an empty field shows up to 20, on both apps: a scrolling row of chips (Ingredient Icon and name) under the field that keeps the panel's height (on web it takes the repeat button's place while the field is empty), ending in a button that opens all of them as a list in the panel, at the same height. A usual tapped in the list shows "In groceries" there. They come from the names Completions already read (`groceries.names`: how often, and when last).
- [x] Often and recent wins, by one plain rule in `packages/shared`. A name written once is no usual. A food with an open line on the list, under any spelling Completions fold together, isn't offered.
- [x] One tap adds it as typing its name would, Store included, and the next usual takes its place. No amount is guessed.
- [x] Typing replaces them with Completions. A household without history sees Add as it is today.
- [x] Works offline from the cached names.
- [x] New strings in every locale. **Tests:** the rule; E2E and Maestro for a tap.

## Comments

- Rule (`usualNames`): written twice or more, ranked by times written ÷ (1 + months since last written).
- New `groceries.usuals` read over the same rows; `names` keeps returning strings, which released apps expect.
- A tap sends the name as it stands (no parsing, so no amount); the sheet stays open even with Add multiple off.
- Maestro flow `groceries-usuals.yaml` written, not run; the iPhone views are unchecked on a simulator.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium), 74cd2047f.
- fix: on iPhone a usual tapped with a repeat set went through the recurring path and was parsed ("7 Up"); usuals are not offered while a repeat is set, as on web (d8136f6d1). The iPhone sheet grew 48 pt with the row; it keeps one height, the row in room kept under the card as the canvas's iPhone frames show (305125305). Panel has `height` and `usePanelHeight`, so the web panel no longer walks the Panel's DOM (8f1e25036). List open and list height apart (6cbd5ccfd), a `list` action for the button (ec89b7e68), tagged steps (fed724536).
- reject: `usualNames` ranking an invalid date first (its only caller filters missing dates); docs and release notes (ticket 13).
- For Mike to veto: the iPhone Add sheet is now 48 pt taller for every household, also one without history, where the ticket says Add stays as it is today.
- Gates green on an independent run at c2ad3c376; usuals E2E 3 of 3. No re-review of the fix round: the height is a simulator check, in the final pass. Not run: Maestro, a simulator.

### Simulator pass (2026-12-28, at 9bf1d0a8e)

- Seen: the row, the list of all usuals and "In groceries" work; the sheet's height is steady on the 18 Pro and the Pro Max. `groceries-usuals.yaml` passed three times in a row as written.
- For Mike: a household without usuals has about 110 pt of empty sheet between "Add multiple" and the keyboard (part of it is the completions' room).
- Mike, 2026-12-28: the empty space in the Add sheet for a household without usuals is fine.
