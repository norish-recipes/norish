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

## Review of the fixes

One reviewer read `8977f570e..e2106ca00`. Five findings:

- **A refusal for an unreadable address lost "The site":** fixed in `cc05e4401`.
- **A library card is a link that holds the photo's button and the heart:** left. It was so before this branch (`690c1dd7d`), and changing it redraws how a library card takes presses. For Mike.
- **Scroll restore can pull back a scroll that comes with a DOM change before the reader has touched the page:** left. It lasts one frame, ends at the first scroll with no change beside it, and the resize hold already did the same.
- **A quick A, B, A switch leaves a stale left tab (iPhone):** left. It caps nothing: the shown tab is read first and the next switch overwrites it.
- **The step gap test counts elements:** left. An empty gap has no text or role to assert, and the count is what fails when the wrapper comes back.

The same reviewer confirmed that one tap on a recipe photo or video waits 250 ms only where the reader can favourite.

## Device pass

- **A tap on a stuck tab jumped back to the photo (iPhone):** two causes. On the Duo the switch sticks in the top strip, where iOS takes any tap as "scroll to the top"; the recipe page no longer answers that tap there, and still does on other iPhones: `a4579aa7e`. And since `7625b3a22` a switch from further down a tall tab to a short one lost the height kept for it, on every iPhone: `6dab9331c`.
- **Blurred photo top on reopening:** fixed in `72864c366`. The page asked for iOS's `soft` edge effect, which hazes at rest, and React Native reuses scroll views with the last page's effect still on; `PhotoPageMarker` now names iOS's own effect on the page's scroll view. It is one view more, so an unused wrapper went: XCTest reads no tree deeper than 60 views.
- **A loaded recipe from Search 116 pt too low:** fixed in `f25e40ff3`. The Search tab lacked `disableAutomaticContentInsets`, which Recipes had, so iOS insetted the page under the header. `recipe-reopen.yaml` fails without it. Both were so at `690c1dd7d`.

One reviewer read the device pass fixes. The kept height, the Search inset and the removed wrapper were clean. Three findings:

- **The recipe's scroll view now drives the tab bar's minimising:** rejected. The bar minimised on a scrolled recipe before the fix too, as the earlier screenshots show.
- **The photo carousel also claims the status bar tap:** rejected. The tap scrolls a recipe with a photo to the top on the simulator.
- **The edge effect test read only the top edge:** fixed; it reads all three.

## Owner's round, 2026-12-13

- **Add to groceries is the filled button again, at the end of the card:** web `e825506e7`, iPhone `76cf260eb`.
- **The tab switch scrolls away with the page:** web `c90c6eb41`, iPhone `8a4bbcca6`, its Duo flow `a9c625657`, names `cba1396c2`.

One reviewer read the round. Remnants of sticking, the kept behaviour on both apps, the desktop footer, the skeleton and the shared link were clean. One finding:

- **The iPhone's tests pass with the text button back:** rejected. The button and icon are mocked there, so the only assertion open is on a variant or class name, which says nothing a reader sees. The look was checked by hand on the iPhone and both Duo postures; the web's is in its E2E.
