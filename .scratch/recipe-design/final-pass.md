# Final pass

The findings of the final review of `690c1dd7d..HEAD`, and what came of each.

1. **Photo swallowed keys and nested controls (web):** fixed in `f230200f7`, on the recipe page and the library cards. With favourites on, one tap on a photo or video now waits 250 ms before it opens or pauses, as library cards did.
2. **Red E2E specs:** `1fa94e1b3`, `9f9878929`, `63da16716`. `household-categories` looked in the wrong place: categories moved to the Info tab. The page never lost them.
3. **Scroll restore gave up on a page that shrank, then grew:** held; fixed in `270d26f29`.
4. **Empty gap under a step:** fixed in `9daaaa52e`. The iPhone draws no wrapper, so it had none.
5. **Four-line comment in `origin-card.tsx`:** `b4e6f5416`.
6. **Leaving tab jumped back to its full height (iPhone):** the limit did flip, as a unit test shows; fixed in `7625b3a22`. The old jump itself was never recorded.
7. **Skeleton's photo height (iPhone):** fixed in `ae70bd5b4` and `4cfad11b3`. The skeleton measures its title block as the page does, and draws a two-line description and times. On the closed Duo a recipe with more or less text than that still moves its title by the difference; the tabs stay put.
8. **"+N more" colour:** `15fee13f2`. No other text in the branch's mobile diff used `text-accent`.
9. **Page action while a recipe loads or is missing:** held; fixed in `00279e42e`. `recipeAction` decides it for the iPhone and the Duo.
10. **Info tab field assembly:** shared in `a61ef2470`.
11. **`urlHost`:** used in all three places in `493bb5c6e`. `products.ts` keeps its null for an address that is no URL.
12. **`rowHairline`:** one signature in both apps, `e01f1c747`.

## Search button on the Duo

Still there. Unfolding the running app on the Recipes tab, with no recipe opened, blew the button up over the page in 2 of about 12 tries, both soon after a fresh launch. Nothing in this branch's shell diff touches the native tab bar's button, and `.scratch/ios-duo/spec.md` recorded the same thing on 2026-12-10, before this branch's range. The older build was not rebuilt to compare.
