# 04: Transcription settings of their own

**What to build:** transcription becomes a server config block beside video, image generation and the Decision Model, and works with video imports off. The current form keeps working until 05.

**Blocked by:** none

**Status:** ready-for-agent

- [x] The runtime's `transcribe` reads the new block and no longer asks whether video imports are on; a video import still does.
- [x] Saved settings move once at startup, from any earlier release, key included. The `TRANSCRIPTION_*` variables seed the new block.
- [x] The AI provider's key is reused only where transcription uses the same provider; another provider needs its own (Mike, 2026-12-23). A saved setup that borrowed the key of another provider is told so.
- [x] Rejected keys, model listing and master key rotation follow the new block.
- [x] `transcribe` passes on a language where the provider takes one.
- [x] **Tests:** the upgrade test in the spec; a video import before and after.

## Comments

**2026-12-24, built.**

- The AI endpoint follows the key's rule. The move writes an endpoint borrowed from another provider into the new block, so that setup keeps its address.
- "Told so" is an entry in `admin.aiKeyRejections` with `since: null`, shown where a rejected key is shown. It covers providers that need a key. A generic endpoint may need none, so there its 401 or 403 says it, which was not noticed before.
- The form saves the two blocks separately, transcription first. Its transcription fields now work with video imports or AI off.
- `transcribe(audioPath, locale?)` sends the language code ("pt" for "pt-BR") to every provider but Ollama, which has no field for it.
- Rotation needed no change, as it re-seals every `server_config` row with a secret. The upgrade test proves the new row is sealed; no rotation test names this block. The video import test covers the speech request and the refusal with video off, not a whole import.
- Deviation: the block, the missing-key notice and the language share one commit, as they touch the same files.

**Review, round 1 (2026-12-24).** Standards on Haiku, Spec on Opus high (Neon unavailable, so no cross-family check). The startup move held in every starting state the reviewer walked. Dispositions:

- S1 fix: a generic endpoint that borrowed another provider's key isn't told at upgrade, and its later refusal says a key was refused though none was sent. The move logs it, and a refusal with no key sent says a key is missing.
- S2 fix: the missing-key note goes stale when the fix is made in the AI block; the AI save rereads it too.
- S3 fix: the note states the wrong cause when both providers match and the AI block has no key, under a title about a key that stopped working. One text that is true in both cases, shown only while transcription is on.
- S4 defer to 05: turning video and transcription off together can half-save. Ticket 05 gives transcription its own form.
- T1 fix: comments over two lines (`transcribe`, `useAIKeyRejections`).
- T2 fix: `since: null` stands for "no key"; give it an honest shape and drop the dead `?? []`.
- T3 fix: the missing-key rule sits in the router; it belongs beside `listKeyRejections`.
- T4 fix: `updateTranscriptionConfig` is the fourth copy of one save shape.
- T5 fix: nested ternary in `errors.ts`.
- T6 verify: `isTranscriptionKeyMissing` is right only if a masked key still counts as present.
- T7 reject: `transcribe`'s `locale` is asked for by the ticket. T8 defer to 05: one form saving two blocks. Docs, release note and the stale line in `ai-provider.md`: ticket 13.

**Fix round 1 (2026-12-24).** S1-S3 and T1-T5 are fixed. T6 holds: the mask is a non-empty string, so a saved key reads as present, and a test on real rows now pins it.
An empty key now removes the stored one in the AI and Decision Model blocks too, as the four share one save; their forms never send one.

**Review, round 2 (2026-12-24).** Opus high on the fix round. No saved key is removed, replaced or exposed by accident: no caller sends an empty `apiKey` to mean "unchanged". Two findings, both fix:

- U1: a note on transcription outlives its fix in the AI block: an AI save forgets only its own note, so "the provider refused the key" stays after the borrowed key is replaced.
- U2: for a generic endpoint a refused note can read as "has no API key" once the AI block changes (`key-rejections.ts:76-78` takes any note for a missing one).

**Fix round 2 (2026-12-24).** U1 and U2 are fixed. Image generation borrows from the AI block too, so an AI save forgets its note the same way; the Decision Model borrows nothing.
