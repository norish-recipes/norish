# Final pass

Whole-branch review of `1df5ed397..3b3f417b5` (2026-12-24): Standards by Haiku, Spec in two halves by Opus (server and shared logic at high, the two apps and the docs at medium). No cross-model review: Neon was unavailable all run. Every finding has one disposition.

## Spec, server and shared logic

- **S1, fix (high).** The plain Groceries reading mixes two foods and gives the amount to the wrong one (`spoken-pantry.ts:596` `namesAnOffer`, `:604` `lostInside`): "two eggs 500 grams flour" becomes `two eggs flour`, 500 gram. A number inside a piece never leaves the name and is never the amount; the piece is kept whole as said. `namesAnOffer` goes.
- **S2, fix.** A phrase read without AI as one name over 100 characters turns every word green and leaves no row (`use-phrase-queue.ts:78`, `use-pantry-to-add.ts:352`, `readSpokenGroceries`). Words turn green only for rows the list took; the rest stay grey and "No foods heard" shows.
- **S3, fix.** `pantry.readPhoto`'s answer (names, amounts, boxes) is kept in Valkey for 7 days by the idempotency middleware, which exempts only `speech.*` (`idempotency-middleware.ts:230`). One list of procedures whose content is never kept, read by the Outbox and by this middleware.
- **S4, fix in part.** A voice clip can outlive a crash: the sweep of `video-temp` at boot runs only with `VIDEO_PARSING_ENABLED`. It runs at every boot. Rejected: shortening the nightly sweep's window; a clip is deleted on every path but a crash.
- **S5, fix (docs).** The Upgrade notes do not say that a server with a transcription provider shows the microphone to every member after the upgrade. Same as A9.

## Spec, the two apps and the docs

- **A1, fix.** Web: a failed or refused photo cannot be let go without a camera, and holds the panel open (`photo-stage.tsx:243-283`, `:295`, `add-to-pantry-panel.tsx:223`). The iPhone's rule (ticket 12 R1): a failed or refused photo can always be let go.
- **A2, fix.** iPhone Groceries: Add drops a part that could not be read without a word (`add-groceries-screen.tsx:117`). As on the web (ticket 09): Add keeps the listening view open with its "Try again". One rule in shared-react.
- **A3, fix.** iPhone: after closing the listening view nothing shows that a phrase is still being read (`add-groceries-screen.tsx:218`, `pantry-add-screen.tsx:370`, `:406`). As the web got in ticket 08 C3.
- **A4, fix in part; the rest is Mike's.** Web without AI: text a provider invents for a silent clip becomes rows. A transcript that is only bracketed markers ("[BLANK_AUDIO]", "(silence)") has no words and is dropped as nothing heard. Words such as "Thank you." cannot be told from speech; whether the cutter's threshold must rise is decided by the kitchen check (ticket 14).
- **A5, fix.** Web: photos already read cannot be reopened offline (`barcode-scanner.tsx:57`). As ticket 12 S4.
- **A6, fix (docs).** Privacy page: the server passes spoken text to the administrator's AI provider; the Demo sends grocery photos, phrases and web clips out too, not only recipe imports.
- **A7, fix (docs and code).** Shopping page: the scan button's names, the On-device Model offline, "Add groceries" on the web. Bulgarian dates: days 10, 11 and 12 fail in every month ("мляко до 12 декември" → 12 × "мляко до декември"); a fault in the reader, fixed there with a test over all 336 dates.
- **A8, fix.** iPhone: a talk with no words ends without the note the web gives (`use-listening.ts:176` against the web's `:141`). One rule.
- **A9, fix (docs).** See S5.
- **A10, fix.** Offline, "Try again" on words that could not be read works on the iPhone (plain reading) and is disabled on the web. The web reads them plainly too.
- **A11, fix.** Offline, "Take another" on a read photo is enabled on the web and disabled on the iPhone. A new photo needs a connection on both.

## Standards

- **T1, fix.** Mobile announces every failed part as "could not be read"; the rule that tells unheard from unread sits in a web hook. It moves to `spoken-phrases.ts` and `useTalkTold` derives the words.
- **T2, fix.** One locale rule, two answers: `spoken-phrase.ts:33` and `grocery-photo.ts:80` name a different language for `pt-BR`. One `languageOf(locale)` beside `languageSection`.
- **T3, fix.** Comments over two lines: `pantry.ts:80`, `use-spoken-language.ts:15`, `spoken-foods.ts:137`, `spoken-pantry.ts:284`, `:622`, `runtime.ts:501`, `use-pantry-to-add.ts:311`.
- **T4, fix.** `use-hear-clip.ts:19` builds `FormData` by hand; `uploadForm` exists.
- **T5, fix.** Casts in tests: `use-admin-config-mutations.test.ts:29` (`as never`), `request-body-cap.test.ts:104`, `speaking.e2e.ts:81`.
- **T6, fix.** Written twice or three times: the error-code read (`use-hear-clip.ts:27`, `use-read-phrase.ts:26`, `use-grocery-photos.ts:155`); the reader effect and the language-chosen behaviour on web and mobile (into `useTalk`); the "just read" highlight (`useJustRead`, `use-fresh-rows.ts`); `IconDisc` beside `iconCircle`; two timeout mechanisms.
- **T7, fix.** Exports nothing imports: `AISection`, `PhotoFind`, `KeyRejection`, `AI_PROVIDERS_NEED_ENDPOINT`.
- **T8, fix.** `speech.groceryStores` keeps names out of URLs only by the POST override at `trpc-links.ts:270`: a test pins it.
- **T9, reject.** Speech accepts any spoken-language tag while photos take only enabled locales: a phrase keeps the language it was said in (ticket 07).
- **T10, reject.** The `eslint-disable` at `add-grocery-panel.tsx:319` is older than the run and carries its reason.

## Found while taking the pictures

- **P1, fix.** The transcription block's linked-key line reads "Uses the OpenAI Whisper key of your AI provider": it names the transcription provider where the sentence needs the AI provider or none.
- **P2, fix (docs).** `ai-provider.md`'s table says "Provider" and "Model" where the settings say "Decision provider" and "Decision model"; `shopping.md` "Scan a barcode" still says "barcode button" (as A7).

## Fixes, server and shared

- **S1** `0a0367886`: `namesAnOffer` and `lostInside` are gone. An amount stands only where it was taken off the start or the end of a piece and no other number (an article counts) is in it; else the piece is kept as said. So "a pack of 12 eggs", "two bottles of seven up" and "2 or 3 eggs" also stay whole, without an amount. Differential, 4,800 phrases in 8 locales: Pantry 0 changed; Groceries 672 (673 rows), all kept as said, none gained an amount: 516 with a number inside, 140 with one at each end ("two eggs 500 grams"), 17 others with "7up" in them, 16 of which had become 7 × "up".
- **S2** `d51fb45b5`: a reading says of each word which row it came from, and `replaceGroup` which rows it took. An "and" goes with the part before it, so it is grey after a part that left no row.
- **S3** `187b565a9`: `NEVER_KEPT_PATHS` in `packages/shared/src/lib/never-kept.ts`, read by the Outbox, the idempotency middleware, the error log and the POST override. A test holds every `speech` procedure to the list. The Demo's import limit keeps its own list: it says what is counted, not what is kept.
- **S4** `f5b12eab5`: the sweep keeps its one-hour age, so a clip younger than that at boot goes with the nightly task.
- **A4** `f88dc7b23`: only brackets, parentheses and whitespace make a transcript empty. Beside real words a marker stays, as "melk (halfvol)" looks the same.
- **A7** `5c0df197e`: Bulgarian data shows the cause: its short months are digits ("12"), so the day was read as a month. A month's form in digits is no word, in any language.
- **P1** `28dab9fda`: "Uses the key of your AI provider", without a name, for transcription and image generation, in 20 locales.
- **T2** `08392812d`: `languageOf` keeps the region: "Brazilian Portuguese" for both. No third caller.
- **T3** `7dca05e14`. Left: file headers of two lines of text, and the `eslint-disable` of T10.
- **T4, T6** `828640942`: `errorCodeOf` in `trpc-errors.ts`; `AbortSignal.timeout` in both, which React Native 0.88 has. `PhotoFind` (T7) went along.
- **T5** `7ba102eab`, **T7** `e27cebb60`, **T8** `4bbd19017`: the test was there; it now also pins the POST.

## Fixes, apps

- **A1, A5, A11** `eff963542`: `photoActions` in shared-react says for both apps when a photo can be let go of (always while it is not read) and when another can be taken. So the iPhone now shows Cancel with a camera too. Offline the web's scan button opens the photos there are.
- **A2** `69e334f99`: `unfinished` in `useTalk`. iPhone Pantry Save and web Pantry Save dropped the failed part too; all four now stay on it. A failed part counts only while the listening view is open: after Back it holds no sheet (ticket 08).
- **A3** `69e334f99`: `parts` in `useTalk`; both iPhone sheets list what is still being read.
- **A8** `69e334f99`: `noFoods` asks whether the microphone was on, not whether words came. Groceries says "No groceries heard".
- **A10** `13dba95c1`: a part not heard still waits for the connection.
- **T1** `69e334f99`: `failedPart` in `spoken-phrases.ts`; `useTalkTold` derives the words, each once.
- **T6** `69e334f99`: `languageChosen` in `useTalk`. The reader effect is `useTalkReader` beside it, not an argument: the iPhone's reader depends on what the queue wants next. `df46ae856`: `useJustRead`; `use-fresh-rows.ts` stays for the calendar and the groceries list. `f0fe4a92c`: `iconCircle("disc")`.
- **X1** `21c6e42b7`: `languageSection` falls back to the tag's language part ("en-a").
- `f0fe4a92c` to `13dba95c1` do not typecheck on mobile by themselves: `listening-view.tsx` imports `iconCircle` twice until `69e334f99`.
- **Flow runner** `5469f6dc0`: exits 1, naming the PATH it searched, where `maestro` is not found; a failed spawn's word for a code left the exit at 0. A missing flow and a server that does not start already failed.
- **Announcement** `4d272258f`: `talkTold` leaves out "No foods heard" beside a failed part, on both apps; a count above none is still said first.

## Fixes, docs

- A6: clarified the provider, Demo and photo-result data flows.
- A7, P2: corrected scanner labels, offline reading, failed speech and app-specific grocery entry; Bulgarian dates and plain reading match the tests.
- P2: corrected Decision model field names; the linked-key sentence is not quoted.
- S5, A9: documented web microphone availability and how disabling transcription affects video imports.
- Maestro: documented the missing executable error; the existing flow path was already correct.

## Maestro suite

Seven of 74 flows failed. This run broke none of them and no app code changed: the flows or the runner were wrong.

- **`server-chip`**, flow, `89ceb27ea`: `hideKeyboard` swipes mid-screen, over the Sign up link, and opens Sign up. `218b597c0` (0.28.0) made Sign up a mode of the same screen, so swiping back no longer leaves it. The flow swipes back with the keyboard up; that gesture does go back where there is a page beneath.
- **`duo-bar-items`, `duo-recipe`, `duo-cook`**, runner, `94ff62d71`: they check the closed iPhone Duo's layout (since `6371d9fc9`, `4dfea93c5`, `667469ccb`) and ran on an iPhone 18 Pro, where the timer capsule, the timer pill and the large title are right. Unchanged, they pass on a closed Duo. Tagged `duo-only`, which a run of every flow leaves out, with a line saying so, on any other iPhone.
- **`calendar-remove`**, flow, `a4ac9e8e9`: a planned recipe's sheet has several actions, so Remove is in its Actions menu. `269a5058d` (2026-11-19) took the menu tap out of the flow.
- **`old-server/launch-too-old-signed-in`**, flow, `1cf7ea00e`: a server change while signed in always warns first (mobile-settings ticket 10, in `218b597c0`). The flow checks the warning and confirms it.
- **`recipes-offline-replay`**, shared subflow `import-link`, `f4e364118`: Maestro's typing hides the keyboard until it slides back and lifts the sheet. The wait could end before that, so the tap on Import's old place hit the delete key ("/recip"). Older than the run (`934b9f97a`). Six repeats passed before the fix; without the wait it failed with the same tap position and text. The flow now waits for the keyboard's Go key.

After the fixes: `recipes-offline-replay` 10 of 10, in two batches of five; the other six 3 of 3, the Duo ones on a closed Duo; `import-from-link` and `import-not-a-recipe`, which share the subflow, 1 of 1. `format:check` and `lint` exit 0. The whole suite was not run again.

## Verification (2026-12-24)

- **Gates at `2f5b62c28`, independent run:** `deps:cycles`, `format:check`, `lint`, `typecheck`, `turbo run test --force` (fresh, 0 failures) and `build` all exit 0; the docs app's `pnpm format` and `pnpm build` exit 0.
- **Browser E2E at `2f5b62c28`, as CI runs it:** four shards, 434 passed, none failed or flaky; the base-path build, 12 passed. The base-path run needed `AUTH_URL=http://localhost:3000/norish` set by hand: without it the config refuses the base path before any test runs. Not checked whether CI's own job env passes that check.
- **Maestro at `2f5b62c28`, whole suite once:** 67 of 74 passed; the seven failures are in "Maestro suite" above, none from this run, all fixed in the flows or the runner and re-run green. The whole suite was not run again after those fixes.
- **Not run anywhere:** a real iPhone, a real microphone, a real AI or transcription provider, Safari, Firefox, HEIC photos, VoiceOver or a screen reader by ear, a 0.28 database upgraded in place.
- **No cross-family review** on any ticket or on the final pass: Neon (Gemini) was signed out all run. Reviews were Haiku on Standards and Opus on Spec.
