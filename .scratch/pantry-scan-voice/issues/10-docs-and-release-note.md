# 10: Docs and release note

**What to build:** the Pantry docs and the 0.29.0 release note cover the new Add screen, scanning and speaking. Follow `docs/agents/feature-docs.md`.

**Blocked by:** 04, 05, 06, 07, 08, 09

**Status:** done

- [x] The Pantry section of `apps/docs/docs/groceries/shopping.md`: adding, scanning (HTTPS on the web), speaking (iPhone, the On-device Model and its switch), with pictures retaken.
- [x] The admin Catalogue page's Open Food Facts switch, and the credit to Open Food Facts.
- [x] The 0.29.0 release note.
- [x] The docs app's own gates pass.

## Comments

- Docs in 8a9b5de03 (shopping Pantry: Add screen, Scan a barcode, Speak on iPhone; Open Food Facts switch on ai-provider's Ingredient catalogue, where it lives, with a pointer from admin-settings; credit in ingredients.md; privacy permissions; 0.29.0 Features section and upgrade note), AGENTS.md line in b771d45e6. Docs `pnpm format` 0, `pnpm build` 0, root `turbo run format` 0.
- Pictures: retaken pantry-page-web, pantry-add-web, admin-ingredient-catalogue (AI config staged in the reply, as AI is off on the throwaway server); new pantry-scan-web (Chromium fake camera with kept answers), pantry-add-iphone, pantry-speak-iphone (Release build with an uncommitted fake recogniser; the On-device Model really ran and dated Friday Dec 18). pantry-list-iphone and the landing pantry-mobile jpgs still match the app.
- Seen while shooting: spoken rows show no food icon where tiles and scanned rows do. Docs say the mic needs Dictation on, from 08's M2, which is still open.
- Claims checked against the code by Astra 6.3 (67 sentences). To fix: D1 "never sent to your server" while the saved names, amounts and dates are; D2 the privacy page leaves out the barcode lookup; D3 the catalogue switch needs Save; D4 Add on iPhone, Add to pantry on the web; D5 rows still asking for a food stay after Save; D7 a second identical pack has to leave the camera's view first; D8 what a strict proxy or firewall must allow.
- D6 is code, not words: a spoken or typed row's name can't be changed, while the spec has leftover words "stay for the member to delete". Change, which scanned rows have, goes on every row of the list, on web and iPhone, its field starting with the row's name.
- D6 fixed in fd2d8d450: Change on every row, web and iPhone. D1 to D5, D7, D8 and the new speaking picture in ab3eb440b.
- Open from that round: on the simulator a tap on Done right after typing was once ignored, and a Dutch keyboard once turned "kefir" into "keiharde" on Done though the field asks for no autocorrect. Both go to the fixer with the review's findings.
