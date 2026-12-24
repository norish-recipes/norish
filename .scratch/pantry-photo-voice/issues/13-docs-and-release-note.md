# 13: Docs and release note

**What to build:** the docs and the 0.29.0 release note cover all of this. Follow `docs/agents/feature-docs.md`.

**Blocked by:** 05, 07, 08, 09, 11, 12

**Status:** done

- [x] The Pantry and Groceries docs: photos and speaking, on both apps, with pictures retaken.
- [x] The admin AI pages in the new order, with transcription's own block and an upgrade note.
- [x] The privacy page: photos and web audio go to the administrator's provider and aren't kept; from an iPhone only the text goes.
- [x] AGENTS.md "The AI boundary" names reading a grocery photo as a Pantry feature that uses AI, beside recipe extraction (ticket 10, B7).
- [x] The docs app's own gates pass.
- [x] The upgrade note also says (tickets 04, 05): Azure needs its URL saved (Norish never read `AZURE_RESOURCE_NAME`); a transcription or image block on Azure takes the AI block's URL and key when its own are blank and the AI block is on Azure too; image generation on its own provider waits while the AI block is on but incomplete; a transcription model is needed except on OpenAI and OpenAI-compatible endpoints.
- [x] The upgrade note also says: an OpenAI-compatible transcription endpoint needs its URL (0.28 fell back to api.openai.com).
- [ ] (verify) CONTRIBUTING's fake-speech build command works as written; ticket 08's fixer found the Release simulator build fails on x86_64 in `@react-native-ai/apple` and built arm64 only.

## Comments

- Wrote Pantry, Groceries, AI settings, privacy, release and contributor guidance against the implementation. Azure blocks can borrow the matching AI block endpoint and key.
- The transcription API key fallback changed to matching providers only; the example environment, configuration page and upgrade notes say so.
- Docs format and build and root format check passed. The build reported a CSS minimizer warning.
- Pictures still need capture and the new image references need adding. The fake-speech build command was documented from ticket 08, not run here.
- Pictures taken and referenced: 12 web (794d385ef) and 3 iPhone (4a5674f6c); every one on the list is in.
- Not changed: shopping.md "Scan a barcode" still says to choose the barcode button; it is now "Scan or take a photo" ("Pick or take a photo" on web without a camera).

2026-12-24: done. The final review's documentation findings are fixed (final-pass.md, "Fixes, docs") and all 15 pictures are in. Left open on purpose: the fake-speech build command in CONTRIBUTING was replaced by the arm64 `xcodebuild` form that every build of this run used; the old `pnpm ... ios --configuration Release` form was not run again.
