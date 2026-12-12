# 04: Info groups and header on the iPhone

**What to build:** the five grouped Info cards and the slimmer header on the iPhone, the Duo in both states, and shared links. See the spec, "Header", "Info" and "Hidden Items and shared links".

**Blocked by:** 01

**Status:** done

- [x] Header: categories and tags are gone, matching allergies stay as warning pills.
- [x] The five groups read the shared model from ticket 01, with no visibility rule of their own.
- [x] Added by shows the author's photo, or the initial without one.
- [x] Each cookbook opens, Manage still opens the cookbook sheet, and Source opens the original page.
- [x] Pairs stack at large text sizes, and nothing is cut off at the largest one.
- [x] Right in light and dark, with the dish tint on and off, and in right to left.
- [x] The skeleton matches.
- [x] **Tests:** component tests for the groups, a sparse recipe, Hidden Items and a shared link. The Maestro flows that look for tags, rating or provenance follow.

## Comments

- Decided: a rating without notes gets its own card; pairs stack below 240 pt per font scale; the cookbooks row stacks above 1.4x text; the allergy pills sit under the description. The unused `recipes.cookbooks.cardTitle` left all locales.
- A shared link now shows no author beside its source, as ticket 01 asked.
- Simulator: iPhone and Duo (closed, open) matched the mockups in light, dark, largest text and right to left. Long words break at the largest size, nothing is clipped.
- Not mine, left as is: in right to left the Duo's side bar covers the page's edge (the library screen too). Ticket 08's three-cookbook cap is not built here.
- Review: all five findings fixed. 1 shared hostname helper `3a4ee6bf4`; 2 shared field builder, both apps `1e12cafbf`; 3 stars named for VoiceOver (group label, plus a hint per star as iOS skips the group's) `0a3222031`; 4 logical `ms-auto` `5179c5e72`; 5 lone field takes the row `952b5cedd`.
- The unfolded Duo's skeleton is still one column; ticket 05 takes it.
