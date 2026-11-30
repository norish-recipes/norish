# 01: Request body cap and image-import checks

**What to build:** Every instance refuses oversized bodies before reading them. See the spec, "Hardening for every instance".

**Blocked by:** none

**Status:** done

- [x] The custom server (`packages/api/src/startup/http-server.ts`) answers 413 when `Content-Length` is larger than the largest configured upload limit (the video limit plus a margin), and aborts a streamed or chunked body once it passes that size.
- [x] The tRPC WebSocket server (`packages/trpc/src/ws-server.ts`) sets `maxPayload` to 1 MB.
- [x] `recipes.importFromImages` (`packages/trpc/src/routers/recipes/recipes.ts`) checks:
  - each file's size against `MAX_IMAGE_FILE_SIZE`
  - the count against `MAX_OCR_FILES`
  - the type by magic bytes, as image uploads already do in `storage.ts`
  - that AI is on, refusing the import when it's off
- [x] **Tests:**
  - an over-limit `Content-Length` gets 413
  - a chunked body past the cap is aborted
  - a WebSocket message over 1 MB is refused
  - image import: an 11th file, an oversized file, a non-image, and AI off are each refused

## Comments

- The cap is the largest of the avatar, image and (admin-set) video limits plus 1 MB, read per request that carries a body.
- Chunked bodies are counted by wrapping `req.push`, so Next still reads the stream untouched; the request is destroyed after the 413 is flushed.
- `isValidImageBuffer` from `storage.ts` is now exported and reused for the magic-byte check.
- Image import refuses AI-off with PRECONDITION_FAILED, too many files with BAD_REQUEST, oversize with PAYLOAD_TOO_LARGE. The messages are English only, like the neighbouring procedures.

### Review (7c4957e85..a3e820a65)

- fix: body bytes arriving during the limit lookup were uncounted (f4dcd9c03).
- fix: past the cap with headers already sent, the request was not destroyed (f4dcd9c03).
- fix (verified): Node 26 reads a declared body on an upgrade request as an HTTP body; such upgrades are refused (81c544668).
- fix: the AI-enabled guard is shared in `recipes.ts` (41c9334a3). The video, catalogue and ai-config guards throw other messages and stay.
- fix: `chunked` renamed `transferEncoding` (f4dcd9c03).
- reject: a body Node dumps after an early response is not counted. Dumped bytes are discarded, never buffered, and destroying on early responses would reset clients mid-upload.
- reject: the upgrade guard reads `req.headers`, which Node truncates past `maxHeadersCount`. A body hidden that way still sits behind stream backpressure or `maxPayload`.
- ask: the cap (video limit + 1 MB) also refuses archive uploads above it, which had no ceiling before.
