# 08: Speaking on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the mic button and listening view, with rows from the plain reading. See the spec, "Speaking" and "iPhone speaking".

**Blocked by:** 01, 03, 05

**Status:** ready-for-agent

- [ ] `expo-speech-recognition` on the device only, continuous, with partial results, in the app's language; the mic shows only where that language is supported on the device.
- [ ] The microphone and speech recognition permissions; `app.json` no longer switches the microphone off.
- [ ] Words show as heard; rows appear in the "to add" list as the Pantry's field would read the text; Save adds them.
- [ ] A trailing date phrase ("best before Friday") comes off the food's name and sets the date where the plain reading can read it. If that proves hard, leave the words for the member to delete and say so in Comments.
- [ ] Works offline; scanning and speaking are never on together.
- [ ] New strings in every locale. No patch or local native module.
- [ ] **Tests:** units for phrase to rows; the listening view with a faked recogniser.

## Comments
