# 08: Speaking on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the mic and listening view in the web's Add to pantry. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** done

- [x] The mic shows in a secure context with a microphone, where the server transcribes; disabled offline with its reason.
- [x] The browser cuts a clip at each pause and at stop, so fast talk loses no words at a cut; phrases stay in the order said.
- [x] Words start grey; the ones that became a food turn green (primary), the rest stay grey.
- [x] Transcribing, reading, nothing heard and failed look as on the canvas. The microphone is off as soon as the view closes.
- [x] The language is a small round button left of the mic, showing its code ("EN"), remembered on the device.
- [x] New strings in every locale. **Tests:** units for the cuts; E2E with Chromium's fake microphone.

## Comments

**Built (2026-12-24).** `phrase-cutter.ts` measures loudness every 50 ms (its rule is under Fix round 1). Clips with nothing said are never sent. The numbers are not tuned on a real microphone.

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

**Fix round 1 (2026-12-24).** C1-C5, D1, D2 and three found in ticket 07's re-review are fixed.

- The cutter and the recorders: replaced in fix round 2, below.
- An unheard clip keeps its row and Try again after Back and while a row's step is open. Closing the panel, or a Save that closes it, drops it. (Dropping it on Back, from ticket 07's round 2, was wrong.)
- C5: the example in the placeholder already missed by a little at 390 before the mic and at both widths after it, so the web's placeholder has no example now.
- D2: the iPhone's Dictation line now names a language as the language button does ("Français", was "French").

Ticket 09 imports from `@norish/shared-react/groceries`: `useTalk(list, locale, speaking, { hearing, silence, tell, onNothingLeft }, readOnDevice?)` (phrases as shown, `noFoods`, `leave`, `discard`, `saved`, `tryAgain`), `talkNote`, `BAR_SHARES`, `useSpokenChoice`, `scannedCode`, `useHearClip`, `newPhrase`. Each app's `useListening` and `ListeningView` sit on these and take any list. The view's strings stay in `groceries.pantry`: ticket 09 opens the same view, so it copies none; only `noFoods` ("Say what you have") needs a second wording.

**Review, round 2 (2026-12-24).** The Spec reviewer reran its level series and fake recorder at `679ce5ee4`. Holds: no run lost talk (talk peaking at 1.5× the room is sent); C2 where a start throws; C3, C4, the unheard clip after Back; the move to the shared package changed neither app; ticket 07's last three fixes. Fix, after ticket 09's implementer (one writer at a time), then no further re-review; the final pass reads the cutter again:

- E1 The floor that only goes down also finds the pauses, and that part of my rule was wrong: in a room at .008 wobbling 2 dB, talk with 1.5 s pauses is cut every 25 s (was 3.5 s), so words come up to 25 s late; a minute of silence in a wobbling room sends 12 clips (was 0); a room that got louder sends one silent clip per 25 s for as long as the mic is on. The reviewer's series are the test, whatever rule passes them all: no talk dropped (the round-1 cases), pauses found in an uneven room, silence not sent, and not for ever after a room gets louder.
- E2 A recorder slow to start is discarded after 500 ms and leaves a hole of seconds at every cut (`microphone.ts:120-124`). The old recorder keeps recording until the next has started; only a start that throws falls back.
- E3 Stop just after a cut hands over the empty clip of a recorder that never started, shown as "This part was not heard" (`microphone.ts:133-137`).
- E4 "Eggs and six eggs", remove the six, the phrase grows: the removed row takes the first mention, so the kept eggs becomes 6 eggs (`use-pantry-to-add.ts:326`). A settled row takes the mention with its own amount first.
- E5 The screen reader says "could not be read" for an unheard part (`add-to-pantry-panel.tsx:208`).

Accepted: talk at 1.2× the room is dropped; breathy pauses above the room run to 25 s; the 1.4 factor is picked, not measured (ticket 14 tries it in a kitchen).

**Fix round 2 (2026-12-24).** E1-E5 are fixed. E4 was in one place: ticket 09's list wraps the shared `replaceGroup` and has no copy.

The cutter's rule now, on a level every 50 ms. The room is the quietest tenth of the last 10 s, or of the whole clip where that is longer. Loud is 1.5× the room.

- Quietest tenth, not the minimum: one freak low measurement no longer sets the room, and talk dips to the room between syllables more often than a tenth of the time.
- 10 s: long enough to hold a pause or a dip, short enough that a room that got louder counts as the room again after one silent clip.
- 1.5×: soft talk at 1.5× the room still reaches it, and a room wobbling 2 dB has its pauses under it. At 1.45 a quarter of the runs in that room had a median clip over 6 s.
- 0.005 is the least that counts as loud: under it is the microphone's own hiss.
- A clip holds talk where 10 measurements and a tenth of the clip are loud (a room's wobble reaches that count too rarely), or 2 middle-of-three measurements are over 1.8× the room (a short word; one click never is).
- At a stop 2 loud measurements are enough: nothing follows to tell by, and a doubtful clip is sent.
- Pauses are read from the middle one of three levels, so one wobble does not break a pause. That adds 50 ms to each cut. 700 ms ends a phrase, a 150 ms breath does past 15 s, 25 s always does, and a clip without talk is dropped after 5 s, as before.

Series a-g are unit tests over ten seeds each. Over 200 other seeds: c, e and d (at most one) held in all; b had a median clip of 4.1 s, 8.2 s at worst; a lost nothing but, in 3% of the runs, up to 250 ms at a stop right after a cut. Known limits: a silent room that wobbles 2 dB itself still sends about 18 silent clips a minute, as its loudest tenth looks like soft talk at 1.5×; a soft word under about three quarters of a second, less than 1.8× the room and alone in its clip, is dropped.

Recorders: the old one records until the next has started. Where the next throws, or the old clip reaches 29 s (a second under the server's limit), the old one ends first and a new one starts. A recorder that never started hands over nothing. A silent clip is still handed over where talk began in it while the next one was starting.

Verified: the six gates and the final build, `speaking.e2e.ts` 33/33 and `speaking-groceries.e2e.ts` 15/15 (three rounds each), `pantry.e2e.ts` 29/29, and `pantry-speak.yaml` and `groceries-speak.yaml` on a fresh fake-speech build.

2026-12-24: E1-E5 fixed (434987a3c, 4620e3f9c, 586b4534e, dc0f168ac, d68de7edd). The cutter's rule is in the note above. No review of this round; the final pass reads the cutter. Known and left for a real room (ticket 14), since every level so far is generated: a silent room that wobbles 2 dB still sends about 18 silent clips a minute; a soft word under ¾ s alone in its clip is dropped; a stop right after a cut can lose up to 250 ms.

2026-12-24: done after two review rounds. Gates green at d6e214306 (independent run). Not proven anywhere but a real room and other browsers: the cutter's thresholds, Safari and Firefox.
