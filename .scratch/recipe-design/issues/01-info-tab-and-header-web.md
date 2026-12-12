# 01: Info groups and header on the web

**What to build:** the Info tab as its five grouped cards and the slimmer header, on desktop, mobile web and shared links. Includes the shared model both apps read. See the spec, "Header", "Info" and "Hidden Items and shared links".

**Blocked by:** None, can start immediately

**Status:** done

- [x] `recipe-tabs.ts` and the page's section content describe the five Info groups and which fields show. The iPhone page still builds and shows everything it showed; ticket 04 gives it the new look.
- [x] Header: categories and tags are gone, matching allergies stay as warning pills, order as in the spec.
- [x] Desktop: back, favourite and the menu sit on the photo, with and without a photo. The old back link and the menu beside the title are gone.
- [x] Notes with the rating, Nutrition, Categories | Cuisines and all tags, Country | Region and the note, and the three rows of Added by, Cookbooks and Source.
- [x] Empty fields, dividers and cards drop out, a lone field takes the row, and pairs stack when the card is narrow.
- [x] Every Hidden Item hides its own part and nothing else. Cuisines follow Recipe Provenance.
- [x] A shared link shows no rating, cookbooks, provenance, author or date.
- [x] New strings are in all 19 locales, and skeletons match the new header.
- [x] **Tests:** unit cases for the model (full, sparse, each Hidden Item, shared, tags only), component tests for the header and the groups, and the provenance, shared-link and rating E2E follow the new places.

## Comments

- No new strings: every label exists in all 19 locales. The rating summary keeps "4.5 · 4 ratings" rather than the drawing's two lines.
- Sections carry their `fields`; the iPhone maps them back to its old cards (`utils/recipe-cards.ts`) and leaves categories and tags out of Info until ticket 04.
- The iPhone's shared link still prints an author beside a source, as before; ticket 04 should drop it. The E2E specs are updated and typechecked, not run.

### Review

1. Roadmap clause in `recipe-cards.ts`: fixed in 0a5eccec6.
2. Unused `CreditsCard` re-export: fixed in 331b48da2.
3. Stale cookbooks and origin card names: fixed in 987e62b0d.
4. Credit row layout written three times: fixed in 6eb5d961f, typed in 45142749f.
5. Tag list decided twice: fixed in 18073ad96, formatted in 9fb807944.
6. Lost provenance cases: covered in fafcc31b6.
7. Blank country name: fixed in 7d9ed122e. The iPhone's editor row now shows the endonym, not the code, when no name is stored.
