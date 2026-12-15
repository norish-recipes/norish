# 01: Design canvas for adding to the Pantry

**What to build:** a design canvas, made together with Mike, that settles how adding, scanning and speaking look before either app is built.

**Blocked by:** none

**Status:** done

**Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order. Put this on the canvas as a note too.

- [ ] Drawn on web desktop, web phone and iPhone, starting from today's Pantry cards and the app's own components.
- [ ] **The Add screen:** "From your recipes" and the catalogue matches in the Pantry's card style; a picked suggestion opening the amount, unit and date step; the quick add for staples; the "Add another" switch, new on the web.
- [ ] **The scan and mic buttons** beside the field: scan disabled offline with its reason; no scan button on plain-HTTP web; no mic on the web.
- [ ] **Scanning one pack:** the entry step after a scan, with food and size filled in and the date empty.
- [ ] **Scanning continuously:** the viewfinder with the "to add" list under it, with a row looking up, a found row, a row asking for its food, a row of two packs, date chips, Save, and the Open Food Facts credit line.
- [ ] **Speaking:** the listening view with the words as heard, rows appearing, a row the model has redone with a date, stop, Save, and the warning line (Apple Intelligence off, still downloading).
- [ ] **Preferences:** "Use on-device AI". **Admin Catalogue:** the Open Food Facts switch.
- [ ] Mike's picks are written into Comments with the canvas link.

## Comments

- 2026-12-15: spec and tickets written; Mike asked for the canvas not to be started yet.
- 2026-12-15: canvas round 1 drawn: https://claude.ai/artifact/PUrDtTF6WpSjCZA1GnjsJs (pages Add screen, Scanning, Speaking, Settings; 17 boards on iPhone, web desktop and web phone). Open for Mike: Add A (Pantry cards, two across) or B (smaller tiles, three across); the + on a card is the quick add and a tap elsewhere opens the entry step; the kept milk card when typing; how the plain reading names "milk best before Friday".
- 2026-12-15: Mike picked B (small tiles, three across) on every Add grid; board A removed. He flagged mixed surfaces and non-native iPhone panels. Round 3 redraws the iPhone boards on the native kit: the Add sheet is a scrolling sheet, opaque at its full detent; the entry step, the scanner's to-add list and the correction sheet float as Liquid Glass sheets clear of the screen edges; header buttons are glass and the primary action a solid capsule. Amount, unit and expiry date are one card of rows with the iOS switch and the compact date picker (StockFields). The scanner is the full-screen camera with the list sheet over it and Save in its header. Web keeps a white panel with every fill in sand.
- 2026-12-15: Mike: "we always have save buttons". The Add sheet now shows Add in its header from the start, greyed until there is something to add, like Add groceries.
- 2026-12-15: Mike's answers. (1) The + adds "only after save": a tile's + puts the food on the "to add" list; the sheet's Add saves the list (canvas boards IosStaged and WebAdd). The entry step's button became Done, putting the food on the list (my call, in the spec's veto list). (2) A food already kept opens the entry step like any other: yes, the check corner is gone. (3) The plain reading drops a trailing "best before Friday" and sets the date where it can; if not easy, the words stay for the member to delete (ticket 08).
