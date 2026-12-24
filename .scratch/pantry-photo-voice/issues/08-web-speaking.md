# 08: Speaking on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the mic and listening view in the web's Add to pantry. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** ready-for-agent

- [x] The mic shows in a secure context with a microphone, where the server transcribes; disabled offline with its reason.
- [x] The browser cuts a clip at each pause and at stop, so fast talk loses no words at a cut; phrases stay in the order said.
- [x] Words start grey; the ones that became a food turn green (primary), the rest stay grey.
- [x] Transcribing, reading, nothing heard and failed look as on the canvas. The microphone is off as soon as the view closes.
- [x] The language is a small round button left of the mic, showing its code ("EN"), remembered on the device.
- [x] New strings in every locale. **Tests:** units for the cuts; E2E with Chromium's fake microphone.

## Comments

**Built (2026-12-24).** `phrase-cutter.ts` measures loudness every 50 ms; quiet is under 3× the quietest level of the last 3 s (kept between .006 and .03). A 700 ms pause cuts; past 15 s a 150 ms breath does, and 25 s always does. Clips with nothing said are never sent. The numbers are not tuned on a real microphone.

A cut loses no words: each clip has its own recorder, and the old one stops only once the next has started. Clips are heard one at a time, so words and rows keep their order. No format is asked for: Chromium recorded WebM/Opus (tested end to end); Safari (MP4) and Firefox (Ogg) are untried.

Deviations: a clip that was not heard has no words for the plain reading, so it keeps its failed row and Try again after Back too. The microphone also stops when the page is hidden or goes offline. The language list is Norish's own languages. Closing the panel (X, Escape) drops what is still out; Back keeps it.

Found on the way: a server started from `apps/web` (dev and E2E) never found `ffmpeg-static`, so clips failed there; the image has its own ffmpeg and was fine.

For ticket 09: `useListening(list, locale, speaking, tell, onNothingLeft)`, `useSpokenLanguage`, `SpeakButton`, `UnreadRows` and `ListeningView` (the list is its `children`) know nothing of the Pantry, but their strings are in `groceries.pantry`, and "No foods heard. Say what you have" needs its own wording there. The queue is now in `packages/shared-react/src/groceries` for both apps; ticket 07's round 2 fixes (R1-R3) go there. The fake provider has `control.enqueueTranscript`; a refused clip is asked twice.
