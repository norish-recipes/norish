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
