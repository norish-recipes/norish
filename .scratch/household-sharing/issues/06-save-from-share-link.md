# 06: Save to my recipes

**What to build:** "Save to my recipes" on recipe and cookbook Share Links for a reader signed in from another household, writing their own copy without duplicates. See the spec, "Saving from a Share Link".

**Blocked by:** 01, 04

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] **Copy:** written along the Norish Recipe Archive path (`norish-export.ts` → `norish-writer.ts`) into the reader's household, owned by the reader. Saving a cookbook copies the cookbook and its recipes.
- [ ] **Reuse:** a recipe the household already has by URL (`findExistingRecipe`) is reused. A copied recipe without a URL remembers the Share Link it came from and is reused when that link is saved again. A cookbook save reuses recipes the same way.
- [ ] **Button:** "Save to my recipes" turns into "Open your copy" once the household has it. It isn't shown signed out or to the sharing household itself.
- [ ] **Web and mobile.** On mobile the Share Link opens in the app when signed in.
- [ ] **Tests:** URL reuse, no-URL reuse through the remembered link, a cookbook with one recipe the household already has.
- [ ] **E2E:** a second household saves a shared recipe, then sees "Open your copy" on the same link.
