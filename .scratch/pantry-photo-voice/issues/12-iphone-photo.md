# 12: Photos on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the same on the iPhone, in the scanner's camera and from the photo library.

**Blocked by:** 10

**Status:** done

- [x] The points of 11 that aren't about the browser, with the app's own camera and photo picker.
- [x] The torch sits in the shutter's row, right of the shutter; the photo button left of it.
- [x] The photo is made smaller on the phone, and its temporary file deleted afterwards.
- [x] VoiceOver reads the finds through their rows. The camera permission text covers photos of groceries.
- [x] New strings in every locale. **Tests:** screen tests; Maestro with a photo from the library.

## Comments

- Both temporary files, the camera's or picker's own and the smaller copy, are deleted before the photo is sent; it lives in memory only. The app's `Camera`, `ImagePicker` and `ImageManipulator` caches were empty after the runs on the simulator.
- The photo's state belongs to the Add sheet, so the scanner's × keeps a photo being read. A first tap on a row lights it and its box, a second opens it; VoiceOver's tap always opens.
- The torch is in the bottom row also where the server reads no photos. With no camera, a photo can still be picked. The photo library's permission text names groceries too.
- No new strings: ticket 11's cover the iPhone. Permission texts are English only, as before.
- A simulator's camera gives a made picture, so Maestro presses the shutter too. `/ai` now takes a string `answer`, a failure in those words.
- Not checked: a real iPhone camera and torch, VoiceOver by ear, the phone held sideways, small phones and the Duo.

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus (high), both pinned to `8d12c412d..001f3e681`. No cross-family check: Neon was unavailable. Never stored, made smaller, the upload and Save held up under the Spec review's runs.

Spec:

- **S1, fix.** Without a camera a read photo cannot be brought back: the camera button always goes to the camera, whose refused and failed views offer only "Pick a photo", and the thumbnail needs a granted camera. With photos on the list the button opens the photos; without a camera "Take another" and "Back to scanning" are "Pick a photo".
- **S2, fix.** `become("no")` reopens scanning before the photo is shown, so a barcode in view just after the shutter is still handled: a pack counted twice with "Add multiple" on, a pack's step over the photo with it off. Stay in "capturing" until the photo is shown.
- **S3, fix.** The shutter is enabled before the camera is ready. Hold it until `onCameraReady`, and a capture that fails leaves the member at the camera to press again, not at "This photo could not be read". The restart after "Take another" goes to the device check.
- **S4, fix.** Offline, photos already read cannot be opened (no thumbnail, the sheet's button disabled). They are in memory; only a new photo needs a connection.
- **S5, fix.** Tests that still pass with the code broken: no shrinking, boxes in the wrong place, the photo cropped, VoiceOver's tap only lighting, the busy check on picking removed. One test each that fails on that break.
- **S6, reject.** The app killed mid-shrink can leave a file in iOS's cache folder: the system clears that folder, and a sweep on launch is more code than the case is worth.

Standards:

- **T1, fix.** `pickPhoto` has no `finally`: a pick that rejects leaves the screen "picking" and codes unread.
- **T2, fix.** Rules written on web and iPhone both move to shared code: `PHOTO_WORDS` and the state cascade around it, `findOf` (a row has a find on a shown photo), `NAME_ROOM` with the name-side rule, and the 1568 px edge.
- **T3, fix.** `utils/left-edge.ts` is a feature helper a shared component repeats inline; move it to `apps/mobile/src/lib/` and use it in `segmented.tsx`.
- **T4, fix.** `// @boundaries-ignore as above` says why.
- **T5, fix.** `picture.catch(() => null)` logs the error's code.
- **T6, fix.** `become` is `setBusy`; the round icon disc, now written four times, is one component; `photoRow` is placed once; the Maestro `/ai` fake gets its own field for a failure.
- **T7, reject.** Splitting `pantry-scan-screen.tsx` further and moving `lightFind`: churn on a screen just rewritten.
- **T8, no change.** Transparent picks: the Spec review ran expo's downsampling and they come out white.

**Fix round 1 (2026-12-24).** S1-S5 and T1-T6 are fixed.

- **S1, S4.** Without a camera or a connection the button opens the last photo, with the others as thumbnails. "Take another" and "Back to scanning" are "Pick a photo" without a camera, and "Take another" is held offline. With a camera the button still opens the camera, with the last photo at hand, as on the web.
- **S2, T1.** No code is read from the press until the photo is shown, for the shutter and the picker; a pick that fails gives the camera back.
- **S3.** `expo-camera` tells it is ready once per view, and not when a stopped camera starts again. Each return from a photo, the picker or being offline therefore draws a new camera view, and the shutter waits for it. After a row's step or the app in the background the same view restarts without a signal: a press too early there leaves the member at the camera.
- **S5.** Each listed break was put back and its test failed. Where a photo and its boxes go is `utils/photo-frame.ts`.
- **As on the web.** Without a camera, Cancel on the only photo ends at the refusal; a failed photo offline without a camera goes only with the sheet.
- **Seen on the simulator, light and dark:** a picked photo reopened with the camera refused, and a read one opened and lit offline.
- **Not checked.** As before: a real iPhone camera and torch, VoiceOver by ear, sideways, small phones and the Duo.

**Review, round 2 (2026-12-24).** The one re-review, by the round-1 Spec reviewer, pinned to `b66fe1b21..c1cc745dd`. S1, S2 and S5 hold (none of the twelve breaks survives the tests); the shared rules changed nothing on the web.

- **R1, fix.** With the camera refused, a picked photo that fails offline has no way out: "Try again" and "Pick a photo" are disabled and there is no "Take another", so the failed photo stays until the connection is back. A failed photo can always be let go.
- **R2, fix.** No camera, a failed photo: "Pick a photo" then "Try again" before the picker is up ignores the chosen photo and leaves `busy` at "picking", so "Pick a photo" is dead. The picker's own state ends whatever became of its photo.
- **R3, fix.** A capture that never answers leaves scanning and the shutter off until ×. Clear "capturing" when the camera view is taken away. Not shown that iOS does this.
- **R4, fix.** Each return draws a new camera view and expo-camera sets the torch only before it starts, so the torch button could show on with the light off. A new camera view starts with the torch off, button and light alike.
- **R5, device check.** After a row's step or a return from the background the shutter is not held while the camera restarts; traced only, the likeliest result is no photo and the shutter pressable again.

No review after these; the final pass reads them.

**Fix round 2 (2026-12-24).** R1-R4 are fixed, each in its own commit with a test seen to fail first.

- **R1.** Without a camera, a photo that failed, was refused or showed nothing has "Cancel" under it, where a photo being read has it. **R2.** "Try again" waits while the picker is opening or open, and `read` says whether it took the photo, so the picker always ends. **R3.** "Capturing" ends with its camera view; a picture that comes later is deleted. **R4.** Each camera view starts with its torch off, so it is off after a photo, the picker or being offline.
- **For the device check:** R5; the torch's light, also after a row's step, where the view stays and the button stays on. Round 2 was not looked at on a screen; `pantry-photo` (3 times) and `pantry-scan` pass on a new build, but neither covers R1-R4.

2026-12-24: done after two review rounds. The last fix round (R1-R4) had no review of its own; the final pass read it and found the same dead end on the web (A1), fixed there. Gates and the whole browser E2E suite green at `2f5b62c28`; `pantry-photo.yaml` green in the whole Maestro suite. Not checked: a real iPhone camera and torch, VoiceOver by ear, the phone held sideways, the Duo (ticket 14).
