# 10: The server reads a grocery photo

**What to build:** a procedure for signed-in members that takes a photo and answers the groceries in it.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [x] The new Prompt answers a name in the app's language, an amount only where counted or read off the pack, and a tight box around it where it can give one. Providers answer boxes in different forms (Gemini 0-1000, Claude pixels of the image it sees); the apps get one form.
- [x] A box outside the photo, or one that can't be right, is dropped and its row kept. Amounts are read as typed text is.
- [x] The photo is capped, never written to storage and never logged.
- [x] A model that reads no images gives an error the apps can explain. The apps can tell whether photos are read at all.
- [x] **Tests:** the API tests in the spec.

## Comments

- `pantry.readPhoto` (mutation, FormData `photo` + `locale`) answers `PantryPhotoItemDto[]`: `{ name, amount, unit, box: PantryPhotoBox | null }`, box as `left, top, right, bottom` from 0 to 1.
- Show the shutter on `permissions.canReadPhotos` (`usePermissions`; false on older servers). Where the model may not read images: `data.refusal === MODEL_MAY_NOT_READ_IMAGES_REFUSAL`, only on the provider's own words, so word it as "may not"; any other failure is a plain one, and a model that silently ignores images answers rows or none. The photo must be a JPEG, PNG or WebP by its bytes (anything else is a `BAD_REQUEST`): send JPEG. A `locale` that is not one of the server's falls back to its default.
- Counted as an import in a Demo Instance's limits. The runtime no longer debug-logs a raw error of a request with images. `reasoningEffort` not set: the runtime passes no per-request option.
- Prompt is ticket 02's without the point; `LANGUAGE:` is appended. Gemini's and Claude's boxes stay unmeasured.

**Review, round 1 (2026-12-24).** Standards on Haiku, Spec on Opus (Neon unavailable, so no cross-family check). The photo's path is clean: it stays in memory, with no job, temp file, cache entry or log line. Dispositions:

- A1 fix: tests miss the failure half (nothing on disk and nothing logged after a refused or failed read) and the server side of `canReadPhotos`.
- A2 fix: any 400 or 422 becomes "this model reads no images" (a bad key on Google, a token limit, a content filter, an image the provider can't decode). Only a provider's own words about images may say so, and the apps are told "may not read images".
- A3 fix: HEIC, AVIF and GIF pass the check and are sent as they are; the procedure takes JPEG, PNG and WebP only. The image import has the same gap and is not this ticket.
- A4 fix: an image import's failure lost the provider's reason on the admin job page.
- A5 fix: a locale like `en-abc` passes the check and throws.
- A6 reject: no cap on rows. The model's output limit bounds them and names are cut at 100 characters.
- B1 fix: a doc comment split from its constant in `contracts/zod/pantry.ts`.
- B2 fix: `readPhoto` repeats `importFromImages` (AI gate, size, buffer, image check, base64): one helper for both.
- B3 fix: the image count is passed as a flag and the refusal is decided at two sites with different conditions (`runtime.ts:323`, `:441`); the status test is written twice in `errors.ts`.
- B4 fix: the amount is read by faking a Pantry sentence ("2 food"); read it through the reader's own amount step.
- B5 verify: `read-photo.test.ts` changes `SERVER_CONFIG.UPLOADS_DIR` for every test after it.
- B6 reject: `canReadPhotos` equals "AI on" today, but a named capability that is false on older servers is what the ticket asks for.
- B7 keep: `grocery-photo.ts` sits with the Pantry's server code, not under `ai/`, as recipe extraction sits with the parser. Ticket 13 adds the clause to AGENTS.md's AI boundary.
- Docs and release note: ticket 13.

**Fixes, round 1.** The provider's message stays the error's message, and `isImageRefusal(error)` (`ai/runtime/errors.ts`) tests it for the one list of image wordings; Groq's "content must be a string" is left out, as it doesn't name images.
`readImageUpload` and `assertAIEnabled` (`trpc/src/ai-images.ts`) serve the photo and the image import. B5 did not hold: the test already restored `UPLOADS_DIR` in a `finally`.

**Review, round 2 (2026-12-24).** Opus on the fix round. No import that was accepted before is refused or mislabelled. Five findings, all fix:

- C1: an endpoint whose error is not of the SDK's shape still loses its reason: the job page says "Bad Request" where the body said why.
- C2: for generic-openai, LM Studio and Mistral the JSON-mode retry hides a real image refusal when the retry fails too. Check for the refusal before retrying.
- C3: the disk test passes vacuously for storage paths fixed at import (`RECIPES_BASE_DIR`, `COOKBOOKS_BASE_DIR`).
- C4: a date without a day becomes an amount ("12/2026" is 2026, "24-12" is 24). A photo's amount stands only as a number, or a number and a unit, and nothing else.
- C5: the pattern `image inputs?\b` matches "does not support image inputs larger than 5 MB".

**Fixes, round 2.** C1-C5 fixed. An image refusal keeps the provider's words and is never retried, whatever its status; a bare decimal ("24.12") and a three-decimal amount ("1.000 g") give no amount either, as both can be read two ways.
