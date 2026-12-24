# 05: Admin AI settings, reordered

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the admin AI settings in the order and grouping picked on the canvas, with transcription as its own block. Web only.

**Blocked by:** 01, 04

**Status:** done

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

**Review, round 1 (2026-12-24).** Standards on Haiku, Spec on Opus, which opened the canvas and the author's screenshots and made its own list of the old page: no setting is missing. Neon was unavailable, so no cross-family check. Dispositions:

- S1 fix: a row with incomplete settings looks fine (transcription on Ollama without an endpoint; image generation without a model).
- S2 fix: a generic transcription endpoint on the AI provider's own provider doesn't say it uses that key.
- S3 fix: AI on without its key isn't passed on to the rows that depend on it.
- S4 fix: "Needs transcription" is untrue for a same-provider setup whose endpoint is borrowed, and blocks saving video changes.
- S5 fix: "Configure a transcription provider below" (it is above now, in four locales at least), and a generic image endpoint told it needs its own key.
- S6 fix: a section link works only on page load.
- S7 fix: transcription can be turned off while videos stay on with no word in its form. A line says what that does; the Recipe imports row already flags it.
- S8 fix: no test asserts the three group headings.
- T1 verify: `recipe-details-form.tsx:59,69` makes a new default object each render while the config is undefined, which would loop the render-phase reset.
- T2 fix: four `t(...) as never` casts. T3 fix: no direct tests for `transcriptionState`, `RecipeDetailsForm`, `SharedKeyLine`.
- T4 verify: `advanced-disclosure.tsx`, `shared-key-line.tsx` and the hand-written group headers, against pieces the app already has.
- T5 fix: a hook imports from a component and a form imports a constant from a hook.
- T6 fix: the "may borrow the AI key" rule is written four times and "a cloud provider needs a key" twice; the config package's rule is the one.
- T7 fix: the AI block's field list repeated across the forms; megabytes computed three times; `titleKey`; readiness rules and their copy in one hook; `changedCount` beside `isOverridden`.
- T8 verify: the test double rebuilds structural sharing by hand.
- T9 reject: "Recipe details" for Recipe Enrichment settings is the row's name on the canvas and in the ticket.

2026-12-24: review findings 1-15 and 18 fixed (624577947, 833cd4f88, 997d3098c, bc56b7442, 2a36dd523); 16 keeps `changedCount`; 17 keeps all three after checking Section/SectionHeading, SettingRow, SettingsCard, HeroUI Header and Disclosure.
One behaviour change: the form no longer requires a generic-openai AI key, as the server never did. The 19 non-English strings are unreviewed.

**Review, round 2 (2026-12-24).** Opus on the fix round, with its own table of what the server does, what each row says and what each form saves. The hash handling, the render-loop fix and the removed `isOverridden` hold. Nine findings, all fix:

- V1: Azure without an endpoint looks ready for AI and image generation, and every request fails.
- V2: a blank transcription model is called missing, but the server runs it as `whisper-1`; "Needs model" and "Needs transcription" are then untrue and video changes can't be saved.
- V3: the image form says it uses the Ollama key, which Ollama is never sent.
- V4: "N automatic" counts icons and drawings while image generation is incomplete or off.
- V5: a keyless generic AI endpoint that answers 401 is reported as a refused key (`runtime.ts:374` doesn't say whether a key was sent). The form can save that state now.
- V6: the transcription form's line says a description is enough for a video to import; most videos fail without transcription.
- V7: that line also shows with AI off, when video imports are not on.
- V8: a disabled Save in Recipe imports is unexplained when transcription is what blocks it.
- V9: a test fixture cast with `as never` hides two missing fields and never tests a complete image block.

2026-12-24: V1-V9 fixed (8ff40f4e7, 667691961, 5b61bd043, d8523f726). An Azure setup relying on an `AZURE_RESOURCE_NAME` variable now needs the URL (upgrade note added).
An Ollama refusal carries no status, so it is never noted as a key problem. The new non-English strings are unreviewed.

**Review, round 3 (2026-12-24).** Opus on the second fix round (`b676a5531..ceec16f3f`). V2-V9 hold. Cells still disagree because the server, the rows and the forms each decide "ready" on their own, so this round fixes the cause: one rule per block, and the server refuses what the rule calls missing.

Fix:

- W1 One rule: structured requests, `transcribe`, `generateImage` and the connection Test refuse what `missing…Setting` calls missing, with that reason. A table test proves rule, server and row agree for every provider, block and missing piece.
- W2 The Test button passes Azure with no URL (`connection-tests.ts:124`). Falls out of W1.
- W3 Image generation draws while its row says it needs the AI provider (`generateImage` checks only "enabled"). Falls out of W1.
- W4 A generic transcription endpoint with no URL goes to the OpenAI client's default host. Falls out of W1.
- W5 A blank transcription model counts as ready on every provider, but only OpenAI and an OpenAI-compatible endpoint can serve `whisper-1`. Elsewhere a model is needed.
- W6 The transcription form asks for models without the borrowed endpoint, and the server doesn't borrow it either, so the list is empty.
- W7 Turning AI off with a blank model: the form allows Save and the schema refuses it (in 0.28 too). Turning a block off always saves.
- W8 The upgrade note on Azure says the wrong things stop.

Decided:

- Azure needs its URL saved. `AZURE_RESOURCE_NAME` is the SDK's variable; Norish never read or documented it. A setup that relied on it stops until the URL is entered, and the upgrade note says so. For Mike's veto: the alternative is a start-up step that fills the URL from the variable.
- Ollama without a URL follows what 0.28 ran: if 0.28 ran it on the local default, the rule doesn't call the URL missing; if not, the server's default goes.

Covered elsewhere: open apps not hearing about an AI save is ticket 06's S3.

2026-12-24: W1-W9 fixed (6e6ea7199..HEAD), with ticket 06's three added findings. One rule per block in `server-config.ts`; the requests, the Test, the permission flags and the rows all call it (`ai-readiness.test.ts`).
Needs: cloud providers a key, Azure a key and URL, self-hosted ones a URL, all a model. Two exceptions, both in transcription: Ollama without a URL runs on `localhost:11434`, as 0.28 did (its AI and image blocks refused), and OpenAI and generic endpoints run a blank model as `whisper-1`.
For 07-12: `canReadPhotos` and `canReadPhrases` mean AI is on and complete, `canDrawImages` that and a complete image block, `canTranscribe` a complete transcription block even with AI off. Every save or restore a flag follows publishes `policyUpdated`, so read the flags and never the settings.

**Review, round 4 (2026-12-24).** Opus on the third fix round (`308f5e43a..dce2db751`): no blocker; every request goes through the one rule, W5-W7 and ticket 06's three items hold. Fix, then no further re-review (the final pass reads it):

- X1 The Test refuses on a missing model before it connects (`connection-tests.ts:113`), so a wrong URL or key reads "No model configured". The Test ignores a missing model.
- X2 `isAIEnabled` (`server-config-loader.ts:336`) is "on", not "on and complete", so imports, bulk runs and the flag on both apps start work the runtime then refuses, and a video can be transcribed before its extraction is refused. It follows the rule; `canAIAnswer` folds into it.
- X3 The image form's `canFetchModels` keeps a rule of its own.
- X4 The table test gains blank-string endpoints, a borrowed AI block with no model, and masked keys as the rows receive them.

Accepted, for the upgrade note (all need environment settings to reach): a generic transcription endpoint with a key and no URL used api.openai.com on 0.28 and is refused now; a blank transcription model on Azure or Ollama no longer runs as `whisper-1`. For Mike's veto.

2026-12-24: round 4 fixed. For 08-12: `isAIEnabled`, the server's and the flag, means AI is on and lacks nothing, the same answer as `canReadPhotos` and `canReadPhrases`; `canAIAnswer` is gone. Only the admin forms and rows still read the switch itself, from the config.

2026-12-24: done after four review rounds; the fourth fix round has no review of its own, the final pass reads it. Left open, older than the ticket: with AI on but incomplete a refusal says "disabled" and not which piece is missing, and the admin run buttons stay enabled; no E2E covers a video import in that state.
