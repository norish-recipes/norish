# 05: Admin AI settings, reordered

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the admin AI settings in the order and grouping picked on the canvas, with transcription as its own block. Web only.

**Blocked by:** 01, 04

**Status:** ready-for-agent

- [ ] Three groups: **Connections** (AI provider, Transcription, Image generation, Decision model), **What AI does** (Recipe imports with video, Recipe details with bulk enrichment, Ingredient catalogue) and **Advanced** (Prompts). Every setting that exists today is still there.
- [ ] Each row names the settings inside it and shows its current value; on a phone the value takes the description's place.
- [ ] A row that can't work yet says what it needs, and a button inside goes to that section.
- [ ] A connection to the AI provider's own provider says it uses that key; another provider asks for its own.
- [ ] Links to a section, unsaved-changes marks and the rejected-key note still work.
- [ ] New strings in every locale.
- [ ] **Tests:** component tests, and the admin AI E2E files updated.
