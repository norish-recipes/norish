# 07: Mike's round on the iPhone

**What to build:** the changes Mike asked for on 2026-12-10 after using the build on his iPhone. Where they differ from `spec.md`, this ticket wins.

**Blocked by:** 01 to 06

**Status:** ready-for-agent

- [x] The step ingredient line keeps its names when it opens; the list folds open beneath it, animated. Both apps, recipe page and cook mode.
- [x] Ingredient rows are exactly as before the branch on both apps: one line of text, no aligned columns, no note on its own line. The comma rule goes.
- [x] The rating is the last card in the Info tab on both apps, not under the title.
- [ ] Cook mode on iPhone never blurs or covers the current step.
- [x] A timer chip in the current step can always be pressed (the "20–25 minutes" chip could not, with "4:00" waiting in the bar).
- [x] A time inside bold text is detected and can be pressed, on both apps.
- [x] Spec, docs, release note and images follow in `.scratch/recipe-design/issues/07-docs-release-note-and-images.md`.

Not decided: how a step reads. Mike finds the large numeral above the step text "a bit off" and is "not sure yet".

## Comments

- 2026-12-11 gatekeeper. Range `68e8ff24a..9cb29dce2`. Fold-open line `4762d74f5`; plain rows `fdb144522` (the rows on `main`, since the branch's own starting point had a different unreleased layout); rating card `e8f783a45`, `0e80a19cf`; timer chip press target `ec8749665`; timers in bold `1d0f51424`, `28e2d6e58`.
- The blur had two causes: the current step drew in a fixed slot and was cut when it grew (`547cc78ec`: the previews give way), and the app's own header fade reached into the step (`4bb41996e`). Not reproduced on iOS 26 (no such simulator here); Mike's phone is the check.
- Reviews (Neon): standards one finding (`80c143dc6`); spec and re-review findings all fixed: partly bold ranges `d6320adac`, number-only bold `8ea8881c2`, a number before a bold number `75a548d6d`, underscores inside words `0591d003b`, times never read inside a link `26e7ae5dc` (older bug), inset waits for both heights `9cb29dce2`, test name `b9f0749b4`. A browser test covers bold timers on the web (`d39c231fc`).
- Docs prose `14ef4b54f`. The remaining docs and images are tracked in `.scratch/recipe-design/issues/07-docs-release-note-and-images.md`.
- 2026-12-11 Mike, on the build of `5d08aa6bb`: the blur "can still happen if you scroll down all the way and go up, maybe fast". His iPhone runs iOS 27.2.1, as the simulators do, so the iOS 26 theory above was wrong. Reopened.
- 2026-12-11 gatekeeper. Brightened, the band in Mike's screenshot is a progressive blur with a hard top edge at the top of the step's scroll view: the system scroll edge effect, which cook mode never switched off. `8074a5414` hides it on every edge of every step's scroll view. Not reproduced on the simulator, even with the effect forced on, so Mike's phone is the check.
