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
