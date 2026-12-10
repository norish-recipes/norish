# 06: Docs, release note and images

**What to build:** document the new recipe page following `docs/agents/feature-docs.md`, and retake every image that shows the recipe page.

**Blocked by:** 02, 03, 04, 05

**Status:** done

- [x] `apps/docs/docs/recipes/creating-and-editing.md` describes the tabs, the sticky ingredients and the rating under the title, kept short. Screenshots: web from a running instance, iPhone from the real app on the simulator.
- [x] The 0.29.0 release note describes the new recipe page.
- [x] `.github/assets/readme/hero.png` and `duo.png`, and `apps/landing/assets/screenshots/` `recipe-web-*`, `recipe-mobile-*`, `recipe-mobile-down-*` and `cooking-mobile-*`, are retaken in English.

## Comments

- 2026-12-10 gatekeeper. Prose: `168d16b66`. iPhone images (native app, simulator): `b221eaa29` landing, `d650c808f` docs, `7019a14f3` docs line. Web images: `4cc7499b5`, `2483c40e8` docs, `e99418b60` landing. README banners: `408bb961d`, `500678f9f`.
- Decided: the first banners had the iPhone screenshots edited to fit the old frames (description removed, blank space cut). Rejected; the frames took the iPhone's real aspect ratio and the screenshots go in as taken (`500678f9f`).
- Left as they are: `mobile-recipe-viewer.png` (photo viewer only) and the web recipe-page images that only `versioned_docs` of older releases reference.
- For Mike: the Naan photo was missing from the dev uploads and was cropped from the previous landing capture (upscaled about 13%); the banner's Scale shot shows "organic plain" with "nonfat Greek yogurt" as its note (the spec's comma rule, see the final pass); unscrolled, the floating Cook bar sits over the tab switch on the phone.
