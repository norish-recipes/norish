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

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus, which ran the cutter on level series of its own and a fake recorder (no Gemini review: the provider is signed out). Range `141ca2a06..cc43830e4`. Holds: each clip has its own header and stays under 30 s and 2 MB; a clip keeps its language; every exit stops the tracks and the `AudioContext`, and nothing opens before the press; the mic hides on plain http, without a device or on an older server; clips stay in memory and go only to `speech.hear`; the iPhone's queue is unchanged by the move; scanning and ffmpeg in the image are unchanged.

Fix:

- C1 Fluent talk is thrown away: "loud" is 3× the quietest level of the last 3 s, and talk without pauses raises that level itself, so the clip is judged silent and never sent (29-34 s of talk dropped at .015 over a .01 room and at .006 over .004). In a loud kitchen the .03 cap means no pause is ever found and every cut is forced at 25 s. Speech never raises the bar that judges it: the floor is the quietest level since the microphone opened, pauses are found against it without an upper cap, and a clip is dropped only when nothing in it rose above it. A doubtful clip is sent.
- C2 If the next recorder can't start, the talk is lost silently and a clip that never starts holds up every later one (`microphone.ts:104-107`). Fall back to stopping the old recorder, then starting the new one.
- C3 After Back, nothing shows that a clip is still out: rows appear unannounced and Add leaves the panel open without a reason. The parts still out show there as they do in the view.
- C4 The unheard clip's row says "This part could not be read" and has no words; it says it was not heard. Offline its Try again is off, with the reason.
- C5 (verify) The field's placeholder is cut off at both widths.
- D1 Logic copied between the apps moves to `packages/shared-react`, once: the "no foods" check, the phrase-to-row mapping, the settle flag, `readPlainly`, the bar shares, the note choice, the spoken-language choice (storage passed in) and the "to add" row's asking state. Ticket 09 opens this view from Add groceries on both apps.
- D2 Four comments over two lines. Names and numbers in `phrase-cutter.ts` and `microphone.ts`: `SPOKEN` and `loud` are counts, the 5 s margin, the quiet bounds, `64_000`, the `0.2` loudness scale and `KEPT` reused as the FFT size each get a name and a one-line why. The second `Intl.DisplayNames` in `listening-view.tsx:239` goes.

Handed to ticket 07's fixer (shared code): rows leave the order said after Try again (`use-pantry-to-add.ts:359`, R6).

Rejected: Save discarding an unheard clip whose failed row is showing (the member sees the row and chooses Save; there are no words to read); memoised row components (the React Compiler decides); `tell` and `onNothingLeft` as one object.

Accepted: a forced cut at 25 s without a breath can split a word (shortcut, noted in the code); a row opened from the scanner goes back to the scanner; X and Escape drop what is still out, Back keeps it.
