# 01: Info groups and header on the web

**What to build:** the Info tab as its five grouped cards and the slimmer header, on desktop, mobile web and shared links. Includes the shared model both apps read. See the spec, "Header", "Info" and "Hidden Items and shared links".

**Blocked by:** None, can start immediately

**Status:** ready-for-agent

- [ ] `recipe-tabs.ts` and the page's section content describe the five Info groups and which fields show. The iPhone page still builds and shows everything it showed; ticket 04 gives it the new look.
- [ ] Header: categories and tags are gone, matching allergies stay as warning pills, order as in the spec.
- [ ] Desktop: back, favourite and the menu sit on the photo, with and without a photo. The old back link and the menu beside the title are gone.
- [ ] Notes with the rating, Nutrition, Categories | Cuisines and all tags, Country | Region and the note, and the three rows of Added by, Cookbooks and Source.
- [ ] Empty fields, dividers and cards drop out, a lone field takes the row, and pairs stack when the card is narrow.
- [ ] Every Hidden Item hides its own part and nothing else. Cuisines follow Recipe Provenance.
- [ ] A shared link shows no rating, cookbooks, provenance, author or date.
- [ ] New strings are in all 19 locales, and skeletons match the new header.
- [ ] **Tests:** unit cases for the model (full, sparse, each Hidden Item, shared, tags only), component tests for the header and the groups, and the provenance, shared-link and rating E2E follow the new places.

## Comments
