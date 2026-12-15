# 06: Scanning on web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the scan button and scanner in the web Add panel, one pack or continuous. See the spec, "Scanning a barcode" and "Web scanning".

**Blocked by:** 01, 02, 03, 04

**Status:** ready-for-agent

- [ ] `barcode-detector` with its wasm served by the instance, loaded when the scanner opens; the native `BarcodeDetector` where present.
- [ ] The button shows only in a secure context with a video input, and is disabled offline with its reason.
- [ ] "Add another" off: a scan opens the entry step. On: rows in the "to add" list under the viewfinder, Save adds them.
- [ ] The Open Food Facts credit line while the lookup is on; the camera stops when the scanner closes.
- [ ] New strings in every locale.
- [ ] **Tests:** the scanning part of the spec's web E2E, through Chromium's fake camera.

## Comments
