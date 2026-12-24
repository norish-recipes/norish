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
- Show the shutter on `permissions.canReadPhotos` (`usePermissions`; false on older servers). A model that reads no images: `data.refusal === PANTRY_PHOTO_UNREADABLE_REFUSAL`, a guess from the provider's 400/422 (404 too after a JSON-mode retry); a model that silently ignores images answers rows or none.
- Counted as an import in a Demo Instance's limits. The runtime no longer debug-logs a raw error of a request with images. `reasoningEffort` not set: the runtime passes no per-request option.
- Prompt is ticket 02's without the point; `LANGUAGE:` is appended. Gemini's and Claude's boxes stay unmeasured.
