# 11: Photos on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the shutter in the scanner and picking a photo, with the finds in the photo and their rows on the list.

**Blocked by:** 10

**Status:** ready-for-agent

- [x] Barcodes are still read while the shutter is there. Over plain HTTP, picking or taking a photo still works.
- [x] The photo is made smaller in the browser and lives only in memory until the panel closes.
- [x] Each find has a tight box. A tap on a box or its row lights both, also by keyboard. Without usable boxes the photo stays plain.
- [x] The whole photo shows, never cropped. The button beside the field is a camera, or a barcode where the server reads no photos. Removing a row removes its find.
- [x] Reading, nothing found, failed and offline look as on the canvas.
- [x] New strings in every locale. **Tests:** components; E2E with a photo by file.

## Comments

- **Photo.** 1568 px on its longest side, JPEG 0.85, never enlarged, turned upright by its EXIF before it is sent; the photo on screen is the one sent. A usable box is decided on the server: sides of at least 1%, at most 95% of the photo.
- **Lighting.** Hover or keyboard focus lights a find; on touch the first tap on a row lights it and a second opens it. A second photo only adds rows; thumbnails switch between photos, and so does a tap on another photo's row.
- **Back and Save.** Back keeps a photo being read, as a row on the list; Cancel or closing the panel drops it. Save while one is read keeps the panel open.
- **Found while rendering.** `scrollIntoView` returns a promise in current Chrome, so an effect must not return it.
- **Not tried.** Safari, HEIC, a real phone (Android's chooser may offer no camera for `image/*`), and the cost of reading barcodes at the 1080p now asked for.
- **For ticket 12.** `useGroceryPhotos` and `GroceryPhoto` from `@norish/shared-react/groceries`. The hook takes a promise of a photo already made smaller, so the phone shrinks its own.
