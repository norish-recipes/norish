# 05: Admin AI settings, reordered

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the admin AI settings in the order and grouping picked on the canvas, with transcription as its own block. Web only.

**Blocked by:** 01, 04

**Status:** ready-for-agent

- [x] Three groups: **Connections** (AI provider, Transcription, Image generation, Decision model), **What AI does** (Recipe imports with video, Recipe details with bulk enrichment, Ingredient catalogue) and **Advanced** (Prompts). Every setting that exists today is still there.
- [x] Each row names the settings inside it and shows its current value; on a phone the value takes the description's place.
- [x] A row that can't work yet says what it needs, and a button inside goes to that section.
- [x] A connection to the AI provider's own provider says it uses that key; another provider asks for its own.
- [x] Links to a section, unsaved-changes marks and the rejected-key note still work.
- [x] New strings in every locale.
- [x] **Tests:** component tests, and the admin AI E2E files updated.

## Comments

**2026-12-24, built.** All 57 settings and actions of the old seven sections are on the new page.

- Decided: the open section is kept in the URL (`#transcription`). Rows also say "Needs API key", "Videos off" and "None automatic". `getAllConfigs` now counts changed prompts. A borrowed image key can no longer be revealed from the image section, only under AI provider.
- Deviations: field labels keep today's wording ("Vision model (optional)", "Automatic recipe enrichment"). Test, the image section's intro line and the endpoint fallback hint stay, as removing them was not asked.
- Left for 13: docs pages still name "Bulk enrichment" and the old sections, and seven pictures are outdated.
