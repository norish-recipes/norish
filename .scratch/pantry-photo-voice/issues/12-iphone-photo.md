# 12: Photos on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the same on the iPhone, in the scanner's camera and from the photo library.

**Blocked by:** 10

**Status:** ready-for-agent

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
