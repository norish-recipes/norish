# 03: yt-dlp timeout and size cap

**What to build:** every yt-dlp run ends, and none downloads more than the video limit. Behaviour is otherwise unchanged, so a page's JSON-LD video is still downloaded on import. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Every `execFile` of yt-dlp (`packages/api/src/video/yt-dlp.ts`) gets a timeout and kills the process when it fires.
- [ ] Downloads pass `--max-filesize` with the configured video size limit.
- [ ] A refused or timed-out download fails the video step the way a failed download already does: the recipe imports without the video.
- [ ] **Tests:**
  - the arguments carry `--max-filesize` from the setting
  - a hung process is killed at the timeout
