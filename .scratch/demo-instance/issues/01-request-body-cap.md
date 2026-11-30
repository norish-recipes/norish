# 01: Request body cap and image-import checks

**What to build:** Every instance refuses oversized bodies before reading them. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The custom server (`packages/api/src/startup/http-server.ts`) answers 413 when `Content-Length` is larger than the largest configured upload limit (the video limit plus a margin), and aborts a streamed or chunked body once it passes that size.
- [ ] The tRPC WebSocket server (`packages/trpc/src/ws-server.ts`) sets `maxPayload` to 1 MB.
- [ ] `recipes.importFromImages` (`packages/trpc/src/routers/recipes/recipes.ts`) checks:
  - each file's size against `MAX_IMAGE_FILE_SIZE`
  - the count against `MAX_OCR_FILES`
  - the type by magic bytes, as image uploads already do in `storage.ts`
  - that AI is on, refusing the import when it's off
- [ ] **Tests:**
  - an over-limit `Content-Length` gets 413
  - a chunked body past the cap is aborted
  - a WebSocket message over 1 MB is refused
  - image import: an 11th file, an oversized file, a non-image, and AI off are each refused
