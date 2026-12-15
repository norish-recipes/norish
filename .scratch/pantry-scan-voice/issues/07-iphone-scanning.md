# 07: Scanning on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the scan button and scanner in the Add sheet, one pack or continuous. See the spec, "Scanning a barcode" and "iPhone scanning".

**Blocked by:** 01, 02, 03, 05

**Status:** ready-for-agent

- [ ] `expo-camera` with EAN-13, EAN-8, UPC-A and UPC-E under Norish's own viewfinder; the camera permission text covers scanning.
- [ ] Disabled offline with its reason.
- [ ] "Add another" off: a scan opens the entry step. On: rows in the "to add" list under the viewfinder, Save adds them.
- [ ] The Open Food Facts credit line while the lookup is on.
- [ ] New strings in every locale. No patch or local native module.
- [ ] **Tests:** what runs without a camera (the list, the entry step after a code) on the simulator; the camera itself is ticket 11.

## Comments
