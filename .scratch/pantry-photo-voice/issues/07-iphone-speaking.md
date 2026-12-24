# 07: Speaking on iPhone, redone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view as picked on the canvas. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** done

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

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus with its own run of the hook's interleavings (no Gemini review: the provider is signed out). Range `0ff9f0ef8..e070b6161`. Holds: one reading at a time and no older answer over a newer one, finished phrases only to the server, hesitations cleaned once, words and rows from the same reading, the fake recogniser absent from a normal build.

Fix:

- P1 A reading uses whichever reader is current, not the phrase's own language: switch language mid-phrase and Polish text goes to the On-device Model, or English to the server. A phrase keeps the language and the reader it started with, Try again too.
- P2 Closing the view while a phrase is out drops its answer, and Add then discards the phrase. A reading that is out lands; falls out of P1.
- P3 A touched row can swallow another food: the newest reading's foods take the pinned row's place by position ("eggs no wait bread", eggs touched: bread gets no row). Match a pinned row by its food only.
- P4 "and" turns green when the foods explain every word (`spoken-foods.ts:624`). Only a food's own words are used.
- P5 Save while a reading is out, and the rest comes back empty: the sheet stays open with nothing in it and VoiceOver says "No foods heard". It closes quietly.
- P6 No mic when the recogniser lacks the app's language, so no way to reach the language button.
- P7 (verify) `dark-read.png` shows "Foods are read word for word" under rows an AI read.
- P8 The build refuses `NORISH_FAKE_SPEECH=1` under an EAS build profile.
- Q1 `use-listening.ts` does five jobs: the reader queue and the announcement become their own hooks, `wordsNow`/`unreadWords` a tested pure module. Repeated `mayRestore(…)` and the phrase lookup get one helper each; `say` and the shadowed `gone` get true names.
- Q2 Three ways to take a language from a tag (`codeOf`, `languageOf`, a `split`): one.
- Q3 Three silent catches: log the failure, never the words.
- Q4 (verify) The language choice goes through Device Preferences if that keeps it on the device; if not, a line says why it doesn't.

Rejected: moving the browser E2E's fake provider into a shared workspace so `maestro.mjs` needn't cross into `apps/web`. One fake reused beats a second one or a new workspace for a test helper.

Kept, for Mike's veto: the language list is Norish's own languages that the recogniser has (the ticket says "the languages the recogniser has"; the plain reading and the number words exist only for Norish's). A failed on-device reading is not passed to the server. Slow case accepted: a hung server reading holds the queue up to 30 s.

**Fix round 1 (2026-12-24).** All fixed. P7 held: the shot was taken with the server gone, so the next reader was plain and the line showed under rows an AI had read. Q4 stays in the app's storage: Device Preferences are synced by the server to all the member's phones.

P4: `spoken-foods.test.ts:782` expected the "and" marked; that expectation changed, no `rows` did. A plainly read phrase is still marked whole.

For tickets 09 and 12:

- `useListening(list, spoken, open, heardWords, onNothingLeft)` looks up the reader itself; the screen no longer calls `usePhraseReader`, which now returns `{ reader, modelLine }`. It also returns `hearing`, `saved()`, `modelLine` and `plainGroups` (the groups the plain reading made; "word for word" shows only under a row of one). `ListeningView` has no `plainLine`.
- A phrase (`utils/spoken-phrases.ts`) keeps its `locale`, not a reader (P1 corrected). Each reading, Try again too, goes to who reads that language by then: the On-device Model, else the server, else the plain reading. A reading that is out is never cancelled. One that failed because the server can't be reached, or with the view closed, gives the plain rows; a refusal gives the failed row.
- `useReadPhrase` answers foods, `"unreachable"`, `"timeout"` or null (refused or failed). A timeout counts as unreachable only while the phone is offline.
- `usePhraseQueue` reads the phrases (`record` was `say`), `useTalkTold` tells VoiceOver or closes after a Save. A screen that saves with `reading` true calls `stop()`, then `saved()`.
- `languageOf` is in `lib/i18n/locale-state.ts`, `errorKind` in `@norish/shared/lib/error-kind`.
- `replaceGroup` has no places (fix round 2, below).
- Maestro: `/speech-locales` sets what the fake recogniser has.

**Review, round 2 (2026-12-24).** The Spec reviewer reran its interleavings at `6d3b9856c` and compared 13,500 phrases in nine locales before and after P4 (`rows` identical; 1,515 words went green to grey, all "and"s and punctuation). P1, P2, P5, P6, P8 hold; the split kept the household, AppState and focus guards. Fix, after ticket 08 has moved this logic:

- R1 Rows still take a place by position unless touched (`use-pantry-to-add.ts:328`), so a removed or saved row swallows another food ("eggs" removed, "eggs no wait bread": no bread). No places at all: a phrase's rows are the newest reading's foods, minus the foods of rows the member touched, removed or saved.
- R2 An old server answer lands over newer plain rows (offline, the phrase grows, online again). An answer applies only to the text it read.
- R3 A part that failed before Close is dropped by Add, while one failing just after is kept. On Close, failed parts get the plain reading. (I had accepted this; the reviewer is right that the two cases must agree.)
- R4 Save in the scanner ignores a reading that is out, and an empty rest can close the scanner instead of the sheet (`pantry-scan-screen.tsx:250`, `pantry-add-screen.tsx:89,157`).
- R5 `operation-id-link.ts:70` logs the server's error message for `speech.*` too. Code only, as on the server.

Rejected: greying "and" in a plainly read phrase (the canvas draws it green, and it would grey "macaroni and cheese"). Accepted: a plain Xcode archive isn't guarded against the fake recogniser (releases go through EAS); a server reading that times out online shows the failed row.

**Fix round 2 (2026-12-24).** All fixed, and R6: a phrase's rows sit where it was said, whenever they arrive.

For tickets 09 and 12:

- A phrase's rows are the newest reading's foods in the order said, minus the foods of its settled rows (touched, removed or saved), matched by food only. Each settled row takes one mention, the first left: say "eggs" twice, remove the second, and one stays. Where a name changes between readings an extra row can appear, never a lost food.
- Phrases keep the order of their `startGroup` calls, so call it when the words come in, not when the answer does.
- Rows come while the words still grow (R2 corrected). A phrase counts its text's changes (`version`) and keeps the one its rows were read from (`rowsOf`): an answer lands only if it read a newer version than that, then the current text is read, one reading at a time.
- On Close every failed part with words gets the plain rows; a web clip that was never heard is dropped.
- Every Save in the sheet goes through `actions.save(close)` (`pantry-add-requests.ts`): with a reading out it adds the ready rows and stays, and only that Save's own `close` runs after an empty rest. The web keeps the same in `savedAtRef`.
- Not in Maestro: an empty rest after a Save in the scanner, and phrases answered out of order (both in Vitest).

**Review, round 3 (2026-12-24).** The Spec reviewer ran the real hooks at `4ac2def33`. Holds: every earlier sequence loses nothing; rows show while the words grow with one reading out at a time; no old answer over newer rows; order after Try again, a late answer and a settled row; R3 for parts with words, R4, R5; nothing changes for someone who never speaks. Fix, handed to ticket 08's fixer (it is in these files now), then no further re-review; the final pass reads the queue again:

- A removed duplicate takes the remaining row ("eggs and six eggs", remove one, the AI then names eggs once: no eggs). A removed row takes a mention only when the reading has more of that food than rows of it are listed.
- Close drops an unheard web clip and its Try again. My instruction in round 2 was wrong; the clip keeps its row after Back.
- A failed reading of words the recogniser shortened keeps the old rows (rare): read them plainly.

Accepted knowingly: a food removed and said again in the same phrase stays away; in a new phrase it returns.

2026-12-24: done after three review rounds; the last three findings landed in ticket 08's fix round (0f98468dd, b3970673c, 16ef259b6). Gates green at 679ce5ee4 (independent run). Not proven anywhere but a real iPhone: the microphone, the On-device Model reading non-stop talk, VoiceOver.
