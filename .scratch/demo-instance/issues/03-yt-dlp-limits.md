# 03: yt-dlp timeout and size cap

**What to build:** every yt-dlp run ends, and none downloads more than the video limit. Behaviour is otherwise unchanged, so a page's JSON-LD video is still downloaded on import. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** ready-for-agent

- [x] Every `execFile` of yt-dlp (`packages/api/src/video/yt-dlp.ts`) gets a timeout and kills the process when it fires.
- [x] Downloads pass `--max-filesize` with the configured video size limit.
- [x] A refused or timed-out download fails the video step the way a failed download already does: the recipe imports without the video.
- [x] **Tests:**
  - the arguments carry `--max-filesize` from the setting
  - a hung process is killed at the timeout

## Comments

- decision: one `YT_DLP_TIMEOUT_MS` of 10 minutes for every run. A video at the default 100 MB limit takes about 10 minutes at 1.4 Mbit/s, and the metadata probe, merge and audio extraction add little.
- decision: `execYtDlp` now uses `spawn` in its own process group and kills the group at the timeout, so the ffmpeg child dies too (`execFile` ignores `detached`). The `--version` probe in `yt-dlp-version.ts` got a plain 30 s `timeout`.
- decision: `--max-filesize` comes from `getMaxVideoFileSize()`, the setting the storage layer reads, and goes on both the video download and the audio extraction (which fetches the media too). A skipped file exits 0, so the existing "file not found" check fails the step.
- fix: the output lookup skips `.part`/`.ytdl` names, and a failed video or audio download now removes every file under its name prefix.
- note: a size-refused audio extraction still tries its three formats before failing.
