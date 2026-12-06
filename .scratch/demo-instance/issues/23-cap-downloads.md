# 23: Stop reading a download once it is too large

**What to build:** Norish reads a page it imports whole into memory (`plainFetch`, `packages/api/src/parser/fetch.ts`) with no size limit. `downloadImage` (`packages/shared-server/src/media/storage.ts`) checks a declared length, then reads a response without one whole before checking. A site that streams without end can exhaust the server's memory.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] One helper reads a response up to a byte limit and cancels past it. Pages: 10 MB, a constant. Images: `MAX_IMAGE_FILE_SIZE`.
- [ ] Other reads of a page or file an importer names use it too; check every caller of `guardedFetch`.
- [ ] **Tests:** an endless chunked response is cancelled near the limit for a page and an image; one just under it is read whole, with its charset decoded as before.
- [ ] One release note line.
