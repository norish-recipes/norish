# 11: Photos on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the shutter in the scanner and picking a photo, with the finds in the photo and their rows on the list.

**Blocked by:** 10

**Status:** done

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

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus (high), both pinned to `fc27a5c96..0550dbc54`. No cross-family check: Neon was unavailable.

Spec:

- **S1, fix.** `pantry.readPhoto` is not in `UNCAPTURED_PROCEDURES`, so a cancelled or dropped read is stored in the Outbox and sent again on Replay. Add it, with a test for a cancel and a drop.
- **S2, fix.** Without a camera the button beside the field picks a new photo while one is being read, and `read` drops the one out. With photos on the list the button opens the photo view (so a read photo's boxes are reachable after Back); `read` never drops a photo being read.
- **S3, fix.** Save during a talk returns before the photo check, and the later close never looks at `photos.unread`. One rule for "may the panel close" on both paths.
- **S4, reject.** A barcode in view opens that pack's step, or with "Add multiple" on becomes a row beside the photo's find for the same pack. The spec asks for one camera that keeps reading barcodes; telling that a find is the scanned pack would be a guess, and both rows show before Save. Left for the device check (ticket 14) and listed for Mike.
- **S5, fix.** A transparent PNG turns black where it was clear. Paint white under it.
- **S6, fix.** In dark mode the lit row is barely lighter than its neighbours.

Standards:

- **T1, fix.** `MemoryPhoto` copies the file into state from an effect; preview with an object URL and revoke it, as `import-from-image-modal.tsx` does.
- **T2, fix.** `byKeyboard` and `findRowId` move out of the component file to `lib/`; `useScanKind` moves to `hooks/`.
- **T3, fix.** "A find with a box" is tested in three places; one selector in shared-react.
- **T4, fix.** `asJpeg` repeats `pdf-pages.ts`; one helper in `apps/web/lib`.
- **T5, fix.** `aria-pressed` on a box that cannot unpress; `aria-current`.
- **T6, fix.** Name the bare numbers (`0.12`, `1920`, `1080`).
- **T7, fix.** `list.latestRows().at(-1)!.key` reads the new row by position; `list.add` returns the key.
- **T8, fix.** The light-on-hover-or-focus pair is written twice; one helper.
- **T9, reject.** Splitting `PhotoStage` and `Viewfinder` further, the `photos` flag on the camera hook (one caller), `scanKind` branched in three places: churn on code that reads fine.
- **T10, reject.** `GroceryPhoto<File extends Blob>` stays generic until ticket 12 shows what the iPhone hands over.
- **T11, reject.** The household-guard pattern repeated in four hooks predates this ticket.

**Fix round 1 (2026-12-24).** S1-S3, S5, S6 and T1-T8 are fixed, each in its own commit.

- **S1.** `uncaptured.ts` is the only list of procedures never stored; both apps' Outbox, Replay and the operation-id log read it, so a photo already stored is dropped unsent too.
- **S2.** Without a camera the button opens the photos as soon as there is one. "May not read photos" therefore offers "Pick a photo" there, or it would be a dead end. With a camera the button still opens the camera, with the last photo at hand.
- **S6.** The lit row is the box's green (`success`) at 15%: at 25% the muted text on it falls to 3.6:1 in dark mode, at 15% it is 4.5:1.
- **T1.** The object URL lives as long as the element that shows it (`useSyncExternalStore`), as the photos themselves are kept in shared-react, which has no URLs to revoke.
- **Flaky test, fixed.** "offline the scan button is greyed" failed once. Playwright cuts the page before its service worker, so the app's probe could still be answered and the app stayed Live for 30 s: 6 of 110 runs in a loop, none of 97 with `harness/go-offline.ts`, which the Pantry, photo and speaking specs now use.
- **For ticket 12.** `boxedFinds` joins the exports of `@norish/shared-react/groceries`; `read` does nothing while a photo is being read.
- **Not checked.** Safari, HEIC and real phones, as before. The photo thumbnails keep `aria-pressed`: T5 named only the box.

**Review, round 2 (2026-12-24).** The one re-review, by the round-1 Spec reviewer, pinned to `e3896972c..6aa1a3cd4`. S1, S2, S5 and the refactors hold; the offline test's race is in Playwright, not the app.

- **R1, fix.** S3 holds only while the photo is still being read: a photo that fails (or is refused) before the talk's last phrase comes back empty lets the panel close, and the failure with its "Try again" is gone. After a Save the panel closes only when no photo is out, failed or refused.
- **R2, fix.** `bg-success/15` made the lit row clearer in dark mode (1.08:1 to 1.32:1 against its neighbour) and weaker in light (1.23:1 to 1.10:1). Mark the lit row with the box's own outline as well as the tint, so it does not hang on a shade.

No review after these two; the final pass reads them.

**Fix round 2 (2026-12-24).**

- **R1.** `useGroceryPhotos` now says whether a photo is `pending` (being read, failed or refused), and both apps' Save closes only when none is. The cases where the photo fails first failed before the fix; with the phrase first the panel already stayed open, so those two only guard it.
- **R2.** The lit row keeps its tint and gets the box's green outline, rounded and inset as on the iPhone; looked at in light and dark at 390 and 1280.

2026-12-24: done after two review rounds. The last fix round (R1, R2) has no review of its own; the final pass reads it. All six gates exit 0 at `c1cc745dd` (independent run, tests forced fresh: 16 of 16 tasks). Not checked: Safari, HEIC, real phones.
