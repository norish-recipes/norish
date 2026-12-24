# 06: The server reads a phrase, and hears one

**What to build:** two procedures for signed-in members: a phrase's text to the foods in it, and a clip of one phrase to its text.

**Blocked by:** 03, 04

**Status:** ready-for-agent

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
