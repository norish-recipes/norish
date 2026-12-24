# 06: The server reads a phrase, and hears one

**What to build:** two procedures for signed-in members: a phrase's text to the foods in it, and a clip of one phrase to its text.

**Blocked by:** 03, 04

**Status:** done

- [x] The new Prompt names foods only, and its answer goes through the reading of 03. The Prompt shows in the admin prompts, and CONTEXT.md's count of Prompts is right.
- [x] A clip is capped in size and length, converted as a video's audio is, and deleted afterwards, also on failure. The words said are never logged.
- [x] The apps can tell whether the server reads phrases and whether it transcribes, without seeing any setting.
- [x] **Tests:** the API tests in the spec.

## Comments

- `speech.readPhrase` (mutation, `{ phrase, locale }`) answers `string[]`, the foods as said: clean with `withoutHesitations`, then `checkSpokenFoods`. `speech.hear` (mutation, FormData `clip` + `locale`) answers the text, `""` where nothing was heard. WebM, MP4 or Ogg by bytes.
- Show on `permissions.canReadPhrases` and `permissions.canTranscribe` (false on older servers). `canTranscribe` follows `missingTranscriptionSetting`, so a model is needed.
- Limits in `@norish/shared/contracts/uploads`: `SPOKEN_CLIP_MAX_SECONDS` 30, `SPOKEN_CLIP_MAX_BYTES` 2 MB; over either is `PAYLOAD_TOO_LARGE`. `speech.*` is never stored (Outbox, idempotency).
- A failed transcription, a video's too, now logs the provider's message only, not the raw error. Saving transcription settings tells open apps to reread the flags.
- Both calls count in a Demo Instance's import window (20 an hour), so a web phrase costs two. Not run against a real provider or browser recording; E2E's transcription fake is ticket 08's.

**Review, round 1 (2026-12-24).** Standards by Haiku, Spec by Opus (no Gemini review: the provider is signed out). Range `ddebab481..2c1c3db2e`.

Fix:

- S1 A crash midway leaves the clip in `/tmp`: write it where the scheduled cleanup already sweeps.
- S2 The early size cap is skipped under a base path (`request-body-cap.ts` compares the raw URL).
- S3 `canTranscribe` goes stale after an AI provider save, because that save publishes only when "enabled" changed.
- S4 A member's words can still reach the logs and `api_logs`: `quotes()` misses short stretches and a clip passes `""`. With "unlogged" set, log the status and a fixed message only. This also removes the `""` signal and most of the `unlogged` threading.
- S5 `canReadPhrases` and `canReadPhotos` are true with AI on but no key or endpoint, so the iPhone fails instead of using the plain reading. Both follow one "AI can answer" value; the two flags stay.
- S6 Tests: nothing left on disk after a refused clip (too long, unreadable, conversion timeout); the real `canTranscribe` rule (off, no key, no model); the publish after a transcription save and after an AI save.
- T1 `logFailure`'s comment is four lines.
- T2 The clip conversion repeats `extractAudio`; `readClipUpload` repeats `readImageUpload`; the language naming repeats `grocery-photo.ts`. One of each.
- T3 `ai-images.ts` holds audio too: rename it.
- T4 `SpokenClipError(tooLong: boolean)` becomes a named reason; `AUDIO_BYTES_PER_SECOND` is derived from the bitrate, not restated.
- T5 Names: `answered`, `policyUpdated` with `recipePolicy` for a transcription flag, `{ ...config, provider: config.provider }`, the `.concat`.

Rejected:

- One registry for the four procedure lists (Outbox, idempotency, Demo, body cap): four packages, four meanings, and each list is that module's existing pattern.
- Folding `canReadPhrases` into `canReadPhotos`: an administrator's model may read text and not images (same call as ticket 10).

Accepted as is: an unreadable 2xx answer from a video's transcription now reads "The AI provider failed to answer"; the import's failure still carries the reason.

**Fix round 1.** For 07-09, 11 and 12: `canReadPhotos` and `canReadPhrases` mean AI is on with nothing missing; `canTranscribe` needs no model. A failed `speech.*` call answers only "The AI provider failed to answer." where the provider refused.
`packages/trpc/src/ai-images.ts` is now `ai-uploads.ts`; `transcribe(audioPath, locale, unlogged)`; `SpokenClipError.reason` replaces `tooLong`; `extractAudio` and `hearClip` share `writeTranscriptionAudio`.

**Review, round 2 (2026-12-24).** Opus on the fix round (`910d6c77b..16215def4`): S1-S6 and T1-T5 hold; the moved conversion and upload reader kept their limits, timeouts and messages. Three older gaps, all fix, handed to ticket 05's third fixer because they sit in its files:

- A malformed JSON body to `speech.readPhrase` puts a piece of the phrase in the log and `api_logs` (the parser's message). `speech.*` logs the error code only.
- `updateImageGenerationConfig` and `restoreDefault` don't tell open apps, so `canDrawImages` and the read flags go stale.
- The `as never` in `ai-config-keys.test.ts` goes (two typed calls).

Not re-reviewed after that: the final pass reads these three.

2026-12-24: done. The three round-2 items landed in ticket 05's third round (b825c7f0f, 4fb22dd4e, 76f85ed3f, b19390c8a). Gates green at dce2db751 (independent run).
