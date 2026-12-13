# 07: Docs, release note and images

**What to build:** everything written or pictured about the recipe page matches the new one. Follow `docs/agents/feature-docs.md`.

**Blocked by:** 03, 06, 08

**Status:** done

- [x] The "Recipe page" section of the 0.29.0 release note describes the page as it ships, measured against the last release. English only. It mentions swiping.
- [x] The docs pages that describe the recipe page's tabs, header tags, rating, provenance or step ingredients are right again.
- [x] CONTEXT.md is checked: Hidden Item, Glance Bar and Recipe Provenance still say where things are. Others' uncommitted edits in that file stay as they are.
- [x] Every image that shows the recipe page is retaken: docs, README and landing. Phone images come from the real iOS app on the simulator, with English recipes.
- [x] The line about docs and images still open in `.scratch/recipe-page-tabs/issues/07-*.md` is closed with a pointer here.

## Comments

- Updated `apps/docs/docs/recipes/creating-and-editing.md` and the 0.29.0 recipe page release note.
- Image captures remain for the image pass; the asset and embed inventory is in `.scratch/recipe-design/images-to-retake.md`.
- Images: retaken where the current docs, README and landing show the recipe page: `mobile-duo-closed.png`, `mobile-duo-unfolded.png`, `mobile-recipe-tabs.png`, `recipe-page-desktop.png`, the landing's `recipe-mobile-*` and `recipe-web-*` with their optimized files, README `hero.png` and `duo.png`. Phone images are the iOS app on the simulator.
- Gatekeeper: left as they are, the images only frozen `versioned_docs` pages embed and the ones nothing embeds: they picture older versions. README `duo.png` shows Stuffed Peppers in its desktop window because the Naan's photo is missing on the dev database; for Mike to look at.
