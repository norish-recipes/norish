# 06: Scanning on web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the scan button and scanner in the web Add panel, one pack or continuous. See the spec, "Scanning a barcode" and "Web scanning".

**Blocked by:** 01, 02, 03, 04

**Status:** done

- [x] `barcode-detector` with its wasm served by the instance, loaded when the scanner opens; the native `BarcodeDetector` where present.
- [x] The button shows only in a secure context with a video input, and is disabled offline with its reason.
- [x] "Add another" off: a scan opens the entry step. On: rows in the "to add" list under the viewfinder, Save adds them.
- [x] The Open Food Facts credit line while the lookup is on; the camera stops when the scanner closes.
- [x] New strings in every locale.
- [x] **Tests:** the scanning part of the spec's web E2E, through Chromium's fake camera.

## Comments
- Implementer (2026-12-16, 5b214a8f8..0826ffdbf): the shared rule is `barcodeSightings(now)` in `@norish/shared/lib/barcode` (with `writtenBarcode`); `usePantryAddScreen` gained `scanned(codes, another)`, `scanStep(row)` and `finishScan(step, stock, food?)` for ticket 07. "2 × 1 l" is the shared `toAdd` words.
- The wasm is `new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url)` in a chunk imported only as the scanner opens (`zxing-wasm` is a direct devDependency for that); Turbopack emits it to `_next/static/media`, which the Dockerfile's `.next/` copy carries and the service worker does not precache. No CSP or Permissions-Policy header exists to block it. The reader's JS chunk is precached by the service worker like every chunk, but the page loads it only as the scanner opens (E2E checks the page's network log).
- Decided: the E2E deletes `window.BarcodeDetector`, so every machine runs the wasm reader; codes are seeded as kept Open Food Facts answers, so no test asks it. The plain-HTTP case maps a `.test` host to loopback. A base-path spec checks the wasm under `/norish`.
- Decided: Back from a held step goes to the list and drops the scan; Back from Choose goes where it was opened (scanner or list). The camera also stops while offline and while the tab is hidden.
- Not done: no live check on a real phone camera or Safari (Safari has no BarcodeDetector, so it takes the wasm path the E2E runs).
- Review of 2104d18a5..0826ffdbf (Spec: Astra 6.3 high; Standards: Haiku). To fix: F1 a scanned row's food can't be changed, so a wrong answer can't be re-taught; F2 a reader or video that fails looks like a working scanner; F3 Back and reopening counts the pack in view again; F4 the camera runs through the closing animation; F5 a second pack and a held scan are not announced; F6 no credit on an unknown held scan; F7 one food field and one offers hook; F8 food identity and the choice tiles; F9 unused exports, four copies of `Food`; F10 the step union; F11 pack total, vanished-step rule and announcements move to shared-react for the iPhone; V1 the Choose button's icon repeats the row's.
- Rejected: the shared card class string in entry-step and LookingStep (one line of classes).
- Gatekeeper's decision: a step opened by a scan offers "Change" on its food, which shows "Which food is this?".
- Fixer (2026-12-16, 83dc52adc..729c00163), the interface for ticket 07: `usePantryAddScreen` owns the sightings for the screen's life, so `scanned(texts, another)` takes a frame's raw texts and returns the held row's key (null with "Add another" on). `scanStep(key)` gives a `PantryScanStep` (`food` null while it asks; `scan: { code, held, looking, size }`; `row`; a household mark), or null where the row went, and the screen goes back. One `finish(step, stock, chosen?)` serves typed, picked and scanned steps: a `chosen` food that `sameListedFood` finds different re-teaches the row's code on Save (food only; the server keeps the size). `scanResults` lists every result to say once (`{ key, name }`, name null for "Which food is this?"; a second pack is its own). `list.packs` is the number beside "To add". `ToAddFood` is the one food type. Offers: `usePantryOffers(field, items, words, suggestions?)` and `pantryOffers` moved to `@norish/shared-react/ingredients` (a domain may not import another); each app's `usePantryOfferWords()` gives the words. A step opened by a scan (held or a scanned row) has Change; a typed or picked row has not.
- Re-review (Astra 6.3 medium). To fix: K1 a camera granted while the reader is stalled outlives the close; K2 the announcements keep the last household's food names; K4 an unplugged camera can go back to "on"; W1 "250 grams pack" reads wrong; W2 Change keeps the old food as the title.
- Rejected: K3 two packs scanned before their answer are announced once (one answer settles both); K5 reopening the scanner over the same pack after more than a second counts it (it was out of sight, and the count is on screen).
- K1 fixed in b510000fd, K2 in cd7f7881b, K4 in 08806f77b, W1 in 5e8c40a13, W2 in 520e3ebc4 and f6926018a. All gates 0 at HEAD (run by the fixer; a verifier had 729c00163 at 0), with the pantry E2E (29).
