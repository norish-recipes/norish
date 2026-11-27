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

### Review round 1 (2026-11-27, range 1badea200..b864d7a2c)

Mobile is unbuilt: the app handles only `norish://` links, and universal links cannot cover self-hosted domains. Asked Mike: an "Open in app" action on the web share page, or browser only.

Standards:

- S1 fix: three doc comments run past two lines.
- S2 fix: `norish-copy.ts` repeats the importer's per-recipe write and vocabulary load from `parser.ts`.
- S3 fix: the save looks a recipe up by URL through its own function, not the importer's `findExistingRecipe` step; one lookup for both, living with the recipes repository. No title fallback for saves.
- S4 fix: `SharedCopyDto` is exported and unused.
- S5 fix: `share-link-copies.ts` repeats one lookup shape four times; `COPY_KINDS` is a second per-kind record beside `SHARE_TARGETS`; a positional `undefined`; the reuse lookup runs three times per save.

Spec:

- P1 reject: a save that read its content while the link was active may commit after a revoke; it is a read before the revoke.
- P2 fix (bug): a cookbook copy commits before its recipes are filed in it, so a failure leaves an empty cookbook that a retry then returns as done. Stranded files after a thrown write: verify and clean up.
- P3 reject for images: a copy tolerates a missing image exactly as an archive import does. Verify the failed-save toast says only the outcome.
- P4 reject for categories and foods: creating the ones the reader's household lacks is how the archive path maps them, as the spec asks. Verify the copy carries no more than the public view shows (recipe notes).
- P5 reject: a recipe reused by URL is "had by URL"; if the reader changes that URL, Save returning is correct. Verify an already-open page re-reads the copy state so Open copy does not point at a deleted copy.
- P6 reject: under the Everyone policy every new recipe is announced to everyone; the copy is no different.

Open for Mike: under the Everyone policy Save is offered as under any policy, although the reader can already see the original.
