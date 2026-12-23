# 04: Transcription settings of their own

**What to build:** transcription becomes a server config block beside video, image generation and the Decision Model, and works with video imports off. The current form keeps working until 05.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The runtime's `transcribe` reads the new block and no longer asks whether video imports are on; a video import still does.
- [ ] Saved settings move once at startup, from any earlier release, key included. The `TRANSCRIPTION_*` variables seed the new block.
- [ ] The AI provider's key is reused only where transcription uses the same provider; another provider needs its own (Mike, 2026-12-23). A saved setup that borrowed the key of another provider is told so.
- [ ] Rejected keys, model listing and master key rotation follow the new block.
- [ ] `transcribe` passes on a language where the provider takes one.
- [ ] **Tests:** the upgrade test in the spec; a video import before and after.
