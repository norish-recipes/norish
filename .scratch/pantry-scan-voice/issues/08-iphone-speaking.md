# 08: Speaking on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the mic button and listening view, with rows from the plain reading. See the spec, "Speaking" and "iPhone speaking".

**Blocked by:** 01, 03, 05

**Status:** done

- [x] `expo-speech-recognition` on the device only, continuous, with partial results, in the app's language; the mic shows only where that language is supported on the device.
- [x] The microphone and speech recognition permissions; `app.json` no longer switches the microphone off.
- [x] Words show as heard; rows appear in the "to add" list as the Pantry's field would read the text; Save adds them.
- [x] A trailing date phrase ("best before Friday") comes off the food's name and sets the date where the plain reading can read it. If that proves hard, leave the words for the member to delete and say so in Comments.
- [x] Works offline; scanning and speaking are never on together.
- [x] New strings in every locale. No patch or local native module.
- [x] **Tests:** units for phrase to rows; the listening view with a faked recogniser.

## Comments
- Implementer (2026-12-16, 8e0f6b8fb..fd878a785): the plain reading is `readSpokenPhrase` in `@norish/shared/lib/spoken-pantry` (pauses, each language's "and", number words one to twelve, then `readPantryText` per part). Every library call is in `apps/mobile/src/lib/speech.ts`; `useListening` (one `startGroup` per phrase, `replaceGroup` per partial) is the seam for ticket 09: a phrase ends where `heard(text, final)` gets `final`.
- Checked against the iOS source: `supportsOnDeviceRecognition`, `getSupportedLocales`, `getPermissionsAsync`, `requestPermissionsAsync`, `start` (continuous, interim, `requiresOnDeviceRecognition`, punctuation, volume events), `stop`, `abort`, events `result`/`volumechange`/`error`/`end`. On iOS 18+ a pause gives a final-like result and the next words start afresh, which is the phrase boundary.
- Dates: took the "hard" branch. A part's date is read only as the field reads one (a written date with its year), which dictation never produces; "best before Friday" stays in the name for the member or ticket 09.
- Decided: iOS tells on-device support only for the phone's own language (the default recogniser), so an app language other than the phone's gets no mic. A start that iOS turns down for the language returns to the field and hides the mic until relaunch. The keyboard button beside the big button is the way back to the field; Save stops first and drops later words.
- Not done: the sheet opens at its lower detent as before, so with many rows the list scrolls under the words (no way to raise a detent from JS). Docs (ticket 10): the privacy page's permissions list needs the microphone and speech recognition, audio staying on the phone. Simulator: the mic shows (en-NL phone → en-US), but this Mac has no audio input, so the recogniser ends at once; no Maestro step for it.
- For ticket 11 on a real iPhone: that words arrive and phrases split at pauses (iOS 17 gives one phrase per talk), Dutch on-device, an en-NL phone (default recogniser en-GB, chosen en-US), a call taking the microphone, and VoiceOver's one count on stop.
- Review of 77eadd74d..fd878a785 (Spec: Astra 6.3 high; Standards: Haiku). To fix: S1 a household switch while the permission is asked; S2 the app leaving then; S3 an old talk's end closing a new one; S4 other audio stays interrupted; S5 the mic promised for a region that was not checked; S6 a phrase that empties keeps its rows; S7 a late scan answer spoken while listening; S8 "milk,bread"; S9 a transcript that grows again after a pause doubles its rows (iOS 26, reported); S10 "one and a half litres"; N1 the "and" words kept twice; N2 language and comma helpers; N3 the Settings button twice; N4 hook cleanup, a failed start, unused types, a three-line comment; V1 the listening view opens at half height; V2 the refused line at the largest text; V3 the way back looks like "compose".
- Rejected: splitting every "and" unlike the typed field, and number words as amounts (the spec asks for both in speech); fillers ("uh") as rows (the recogniser drops them, a row can be removed); "de lait" (the typed field reads French so too); a message where iOS turns the language down (after S5 it needs a language removed mid-use).
- Fixed in 490f71699..8f1fdb435 (S1 to S10, N1 to N4, V1 to V3).
- Re-review (Astra 6.3 high, with a simulation of the recogniser). To fix: K1 an en-NL phone lost its mic (gatekeeper: too strict, see below); K2 stop then close can end twice; K3 growing transcripts still double or lose foods; K4 an empty final sends `nomatch`; K5 Czech "a" and Korean "그리고" no longer split; K6 "milk,one and a half litres"; K7 a start that fails with only an error; K8 `as never` in a test.
- Gatekeeper's decision on the mic: iOS tells that the phone's language runs on the device, not in which region. The mic shows then; a region the recogniser turns down is followed by the next one of that language, and the mic hides only when none runs.
- K1 to K8 fixed in b1f6bf27c..afad4148a; exit gates all 0 there.
- Re-review 2 (Astra 6.3 medium). To fix: L1 the recovery timer lets a late "end" reach the next talk; L2 and L3 trimming a grown transcript still doubles or loses foods; L4 a refused microphone counted as a refused language.
- Gatekeeper's decision for L2 and L3: nothing is trimmed any more. A transcript that grows on after a pause is read again whole into the same group, so the list's own matching keeps the rows; only "does this result go on from the last final, or start afresh?" is decided, by where its first words begin.
- L1 fixed in e28fea07d, L2 and L3 in 53c45ddc1, L4 in b9e54a155. All gates 0 (run by the fixer). This last round is reviewed beside ticket 09; what it finds is fixed in 09's round.
- Re-review 3 (Astra 6.3 medium), after closing. To fix in ticket 09's round: M2 Siri and Dictation switched off hides the mic without a word. Rejected: M1 a row removed in the moment between a misread partial and its final can come back (it needs a fresh phrase that begins with the last one's words and a removal within that moment; the row can be removed again).
