# 07: Scanning on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the scan button and scanner in the Add sheet, one pack or continuous. See the spec, "Scanning a barcode" and "iPhone scanning".

**Blocked by:** 01, 02, 03, 05

**Status:** done

- [x] `expo-camera` with EAN-13, EAN-8, UPC-A and UPC-E under Norish's own viewfinder; the camera permission text covers scanning.
- [x] Disabled offline with its reason.
- [x] "Add another" off: a scan opens the entry step. On: rows in the "to add" list under the viewfinder, Save adds them.
- [x] The Open Food Facts credit line while the lookup is on.
- [x] New strings in every locale. No patch or local native module.
- [x] **Tests:** what runs without a camera (the list, the entry step after a code) on the simulator; the camera itself is ticket 11.

## Comments
- The scanner is a full-screen route (`VIEWER_OPTIONS`) over the Add sheet; both read the sheet's one live list through `pantryAddSheet`, so close, a household switch or sign-out leaves nothing. `scanned` now also says how many packs a frame counted, for the haptic.
- A held scan's step opens over the scanner, which then closes itself: re-presenting from the Add sheet after the scanner's dismissal left the sheet hidden behind the step (seen on the simulator).
- New strings `pantry.cameraOff` and `pantry.torch`; `typedChoice` moved to shared-react so web and iPhone take a typed name the same way. One camera text in app.json for photos, covers and scanning; no microphone.
- Seen on the simulator with codes fed through an uncommitted edit: field, held step, asking, every row kind but "looking" (the seeded lookup answers too fast to catch; the component test covers it), refused, no camera, offline, the iOS prompt. The live camera is ticket 11.
- Not done: `expo install --check` reports pre-existing SDK drift (expo 58.1.3, react-native 0.88.2 and others); expo-camera itself matches.
- Review of d033b822b..fcd1791f6 (Spec: Astra 6.3 high; Standards: Haiku). To fix: F1 (blocker) `isAvailableAsync` is web-only, so every iPhone said it has no camera; F2 a typed text survives a household switch; F3 codes read while leaving; F4 the held step under Strict Mode (verify); F5 a typed text hides the list, both apps; F6 a permission given in Settings; F7 two announcements at once; F8 one store for the open sheet; F9 the food choice built twice; F10 the Open Food Facts link; F11 the entry screen's three steps, the camera hook, small duplicates, comments over two lines; V1 the field's hint is cut off beside the button.
- Rejected: one camera permission path for photos and scanning (one asks at a tap, one holds a state; their words say different things); "scanned row" decided three ways (three questions); the tile's two modes (web has the same); the camera text under two plugins (each writes the key, so both must hold it).
- Gatekeeper's decision: no test for "this device has no camera": every iPhone has one. A camera that fails to start says so.
- F1 to F11 and V1 fixed in 43c0ec6b0..5ecd997dc (F4 skipped: the app never runs Strict Mode). Exit gates all 0 at 5ecd997dc.
- Re-review (Astra 6.3 medium): no blocker on the first scan, read line by line against expo-camera's iOS source. To fix: K1 a code read as a row opens; K2 as the app goes to the background; K3 a camera session iOS resets is taken for a failure; K5 correcting a row clears a typed text, both apps; K6 new lint warnings since the run began. Rejected: K4 Strict Mode again.
- K1 and K2 fixed in 8c71f9893, K3 in c13688348, K5 in 3dcc13407, K6 in 27b46482e and 4244cca51 (left: the effect that publishes the sheet, whose dependencies would need memoisation by hand). All gates 0 (run by the fixer), pantry E2E 29, Maestro pantry-scan.
- Review's reading can't replace ticket 11: nobody has seen the camera scan on a real iPhone.
