# 01: Design canvas for the new Pantry

**What to build:** a design canvas, made together with Mike, that settles how the Pantry looks before either app is built.

**Blocked by:** none

**Status:** done

- [x] Drawn on web desktop, web phone, iPhone, and the Duo unfolded (side bar, glass page action, the switch top right). Start from today's screens and the app's own components.
- [x] **The list**, in the spec's order, with one food in each state: run out, expired, expiring soon, several entries, undated, and a plain staple. Include a long list and the In groceries mark.
- [x] **A food opened:** its entries with their amounts and dates, edit, Used up, Thrown away, Restock, Add to groceries, Remove from pantry. Mike chose a panel where nothing happens until Save (2026-12-03); show where that still fits and where it doesn't.
- [x] **Adding**, with the fields below the text. The two apps differ today: on the iPhone, adding is a sheet and the page's field only filters, while on the web one field does both. Settle whether the web keeps that.
- [x] **Add to groceries:** the "In your pantry" lines with the amounts and dates you have, for one entry and for several.
- [x] **Library card:** whether a recipe ranked first for expiring food says so.
- [x] Mike's picks are written into Comments with the canvas link.

## Comments

- 2026-12-13: Mike prefers a card grid and found adding confusing in the first pass. The [revised canvas](../canvas.html) shows the earliest entry on each card. Open the card for all entries. The proposed search field only filters. Add to pantry opens a blank sheet on both platforms. Awaiting feedback on the revised design.
- 2026-12-13: redrawn as a [design canvas](https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok) (iPhone, Duo, web desktop, web phone). Mike's picks are still open; the sticky on the canvas lists what to veto.
- 2026-12-14: Mike's picks, on the [canvas](https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok) as its sticky note. "Rest looks good" after these changes:
  - The button on an entry reads **Used**, not "Used up".
  - Nothing changes until Save. An entry used or thrown away stays in place in plain ink with "Used" or "Thrown away" under it and an Undo; it is not greyed or struck through.
  - Rows in one group have a line between them; nothing else has a line.
  - "In your pantry [Remove]" and "Not in groceries [Add]" stay as today's state rows: the label is the state, the button flips it, Save applies. Remove takes the whole food off the Pantry.
  - On the Duo a sheet is the phone's own form sheet, on the bottom edge; no new modal.
  - Surfaces are the app's own: on iPhone the sand `Card` with `PillButton`s on the glass sheet, on the web the panel's white with tertiary and danger-soft buttons.
  - Open: whether the greyed run-out card with its Restock button on the list also felt off; asked 2026-12-14.
