# 06: Save to my recipes

**What to build:** "Save to my recipes" on recipe and cookbook Share Links for a reader signed in from another household, writing their own copy without duplicates. See the spec, "Saving from a Share Link".

**Blocked by:** 01, 04

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **Copy:** written along the Norish Recipe Archive path (`norish-export.ts` → `norish-writer.ts`) into the reader's household, owned by the reader. Saving a cookbook copies the cookbook and its recipes.
- [x] **Reuse:** a recipe the household already has by URL (`findExistingRecipe`) is reused. A copied recipe without a URL remembers the Share Link it came from and is reused when that link is saved again. A cookbook save reuses recipes the same way.
- [x] **Button:** "Save to my recipes" turns into "Open your copy" once the household has it. It isn't shown signed out or to the sharing household itself.
- [ ] **Web and mobile.** On mobile the Share Link opens in the app when signed in.
- [x] **Tests:** URL reuse, no-URL reuse through the remembered link, a cookbook with one recipe the household already has.
- [x] **E2E:** a second household saves a shared recipe, then sees "Open your copy" on the same link.

## Comments

- The remembered link is a `share_link_copies` table (0097), not a column: a `recipes` → `share_links` key makes an import cycle in db-schema, and a cookbook link's recipes need (link, source recipe) as their key. Its rows go with the link or the copy; the copy survives either. URL reuse is `findRecipeByUrl`, the URL half of `findExistingRecipe` (never its title fallback).
- No duplicates: the check runs again inside `createRecipeWithRefs`' / `createCookbookCopy`'s transaction under a per-household advisory lock; a save that loses deletes the media it wrote. A cookbook recipe already the reader's household's own is reused as is.
- `getShared` answers `copy` (`{ id }` or null) on recipe and cookbook views, and `shareLinks.save` takes the same input, so a cookbook's recipe page saves that recipe. The sharing household is refused (BAD_REQUEST); the Outbox never captures the save. New copies reach the reader's household as `recipeBatchCreated` (plus the cookbook's `created`/`membershipChanged`) and enter enrichment as imports do.
- Not done: mobile. The app opens only `norish://` links (no universal or app links for server URLs), so a Share Link cannot open in it; `useSharedCopy` in shared-react is ready for that screen.
- Tickets 07 and 09: `SHARE_TARGETS.plannedRecipe.saveTarget` (null for now) and `saveRecipeCopies(ctx, [{ recipeId, savedFrom? }])`.
