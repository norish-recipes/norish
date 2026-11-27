# 05: Planned recipe Share Links

**What to build:** A Share Link for one planned recipe, showing the recipe with its day and slot. See the spec, "Share Links".

**Blocked by:** 01, 04

**Status:** done

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **Create:** from a planned recipe in the calendar on web and mobile, by any member of the household whose plan it is on. Notes can't be shared.
- [x] **Page:** the recipe in the read-only view, headed by its day and slot. A link whose planned item was deleted reads like a revoked link.
- [x] **Inventory:** Share Link settings list planned recipe links.
- [x] **E2E:** share a planned recipe, open the link signed out, see the day and slot.

## Comments

- Schema: `share_links.planned_item_id` (0096) joins the one-target check and cascades with the item, so a deleted item's link is gone and reads as dead. The kind is `plannedRecipe`; `getShared` answers `{ kind: "plannedRecipe", date, slot, recipe }` with the item's current day and slot, and its media under `/share/<token>`.
- Every read checks the item is still a recipe (not turned into a note), its maker is still in the plan's household, and that household may view the recipe. Creating and managing need the same of the caller's household; a note is refused NOT_FOUND. Realtime events go to the plan's household only, whatever the policy.
- Web: "Share" sits in the planned recipe panel's footer and opens the share panel in its place ("Share planned recipe"). Mobile: "Share link" in the planned item sheet's header menu replaces it with a `calendar/share` sheet. The public page puts the day and slot above the recipe (top row on desktop, above the Glance Bar on a phone), with no year.
- Not yet seen on a device: the mobile share sheet from the calendar.


### Review round 1 (2026-11-27, range b622acf10..816f84cf7)

Standards:

- S1 fix: the share-links repository repeats the same three joins and the same `where` arm per kind.
- S2 fix: the router's planned-item branch copies the recipe branch's public read.
- S3 fix: comments still say "recipe or cookbook"; `view.kind !== "cookbook"` makes any later kind a recipe silently.
- S4 fix: the kind cascade is written out in five places; one per-kind record in each package.
- S5 fix: day, slot and recipe travel as loose fields; one type.
- S6 reject: a two-field target literal typed by the shared contract needs no helper.
- S7 reject: one kind touching every layer is the layering; S4 is the avoidable part.

Spec:

- P1 fix: deleting a planned item removes its link (decided: the link goes, since nothing is left to reactivate) but tells nobody; the delete announces the removed links. The old-calendar cleanup stays silent: rejected for that path, nobody watches past dates.
- P2 fix (bug): a planned recipe turned into a note (its owner deleted their account) keeps its link, and the admin moderation list then fails to load. A note has no link: remove it when the item becomes a note.
- P3 fix: the web share panel stays open after its item is deleted or becomes a note; mobile closes.

Fix round 1 (b1c855c61..8ed4197c2): S1-S5, P1-P3 fixed. Gates green at 8ed4197c2 on an independent run; E2E `planned-recipe-share-links` and `cookbook-share-links` pass.

### Re-review of fix round 1

- R1 fix: a link made while its item is turning into a note can still slip in, and the moderation list would fail on it. Guard at the read: the moderation query leaves out links whose target is gone, as the maker's inventory does.
- R2 reject: a link made in the instant between collecting links and the cascade goes unannounced; the inventory corrects itself on its next read.
- R3 fix: the calendar delete takes links then the planned row, account deletion the other way round; one order for both.
- R4 verify: after a recipe is deleted, an open calendar (and so the share panel) may keep its planned entries until a reread. Fix only if this ticket caused it; otherwise it is older behaviour to report.
- R5 verify: `gone: isRead && !planned` must not close the share UI while the calendar read is still partial or in flight.

This is the last fix round inside this ticket; anything further goes to the whole-branch review.

Fix round 2 (b8745b28d, 7f7a132a4): R1 and R3 fixed. R4 is older behaviour (the calendar subscription never heard a recipe deletion; unchanged since before this ticket): open for Mike. R5 does not hold: `isRead` is false until the first read lands, and the share UI opens only from an item the calendar already shows. Gates green; E2E `planned-recipe-share-links` passes. The mobile share sheet from the calendar gets the next UI pass.
