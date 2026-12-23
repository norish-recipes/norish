# 11: Photos on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the shutter in the scanner and picking a photo, with the finds in the photo and their rows on the list.

**Blocked by:** 10

**Status:** ready-for-agent

- [ ] Barcodes are still read while the shutter is there. Over plain HTTP, picking or taking a photo still works.
- [ ] The photo is made smaller in the browser and lives only in memory until the panel closes.
- [ ] Each find has a tight box. A tap on a box or its row lights both, also by keyboard. Without usable boxes the photo stays plain.
- [ ] The whole photo shows, never cropped. The button beside the field is a camera, or a barcode where the server reads no photos. Removing a row removes its find.
- [ ] Reading, nothing found, failed and offline look as on the canvas.
- [ ] New strings in every locale. **Tests:** components; E2E with a photo by file.
