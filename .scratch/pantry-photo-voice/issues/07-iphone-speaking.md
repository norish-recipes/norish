# 07: Speaking on iPhone, redone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view as picked on the canvas. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** ready-for-agent

- [x] The On-device Model reads the growing phrase while you talk, one reading at a time, and an older answer never replaces a newer one.
- [x] Where it isn't ready, doesn't read the language or is switched off, the server's AI reads each finished phrase. Without either, or offline, the plain reading's rows show.
- [x] Words start grey; the ones that became a food turn green (primary), the rest stay grey.
- [x] A phrase being read, a read one, unused words and a failed reading each look as on the canvas, and VoiceOver says what matters without talking over the speaker.
- [x] The language is a small round button left of the mic, showing its code ("EN"). It lists the languages the recogniser has and remembers the choice on the device. A language without its dictation files keeps today's line.
- [x] A row the member touched is never replaced, as today.
- [x] New strings in every locale. **Tests:** the hook with a faked recogniser and both readers; Maestro.

## Comments

2026-12-24: built. Decided here: the language list is Norish's own languages that the recogniser also has, by their own names (no Japanese), and the choice is kept in the app's storage on the device, not synced. A touched row is pinned by itself; its phrase's other rows still follow the newest reading, because on iOS 26 a whole talk can be one phrase.
A reader that names foods of which none was said counts as a failed reading; one that names no food gives "No foods heard". A failed on-device reading is not sent to the server; Try again asks whichever reader is current. Save during a reading adds the ready rows and leaves the sheet open for the rest.
Colours: grey is `muted` at 70% and green is `accent` (`accent-text` in dark), since the phone's own `muted` and `accent-text` are equally dark on a light sheet.
Maestro: the speaking flow needs a build made with `NORISH_FAKE_SPEECH=1`, which swaps the recogniser for `maestro/fake-speech.ts`. The runner has `/say`, `/ai` (the browser E2E's fake provider) and `/on-device-model`. The On-device Model's own reading is tested in Vitest only; a real microphone and model are not.
Ticket 09 reuses `useListening` (any list with `startGroup`, `replaceGroup` and `latestRows`), `useSpokenLanguage`, `usePhraseReader`, `ListeningView` (its ids and strings are still the Pantry's) and the fakes. Ticket 12 reuses `ToAddList`'s `markNew` and `children`, and `/ai`.
