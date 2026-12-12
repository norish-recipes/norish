# 08: Three cookbooks at most, and the page action beside search

**What to build:** two things Mike asked for on 2026-12-12 after trying the build on a phone. The Cookbooks row in the Info tab shows three cookbooks at most, on the web and the iPhone. On the iPhone, a page's action button ("Add recipe" on Recipes, and the same button on every other page) lines up with the search button beside it. See the spec, "Cookbooks row, long lists".

**Blocked by:** 04

**Status:** done

- [x] Cookbooks row, web and iPhone: at most three cookbooks, each name on its own line, cut off with an ellipsis when it is too long.
- [x] A recipe in more than three shows "+N more" under them. Pressing it shows the rest in place, each name still opening its cookbook. Manage stays at the end of the row.
- [x] The count of three is decided once in `packages/shared-react`, and both apps read it.
- [x] The new string is in all 19 locales, with the plural forms each language needs.
- [x] iPhone page action: the button is as tall as the search button beside it and sits on the same line, on every page that has one, on the iPhone and the Duo in both states.
- [x] iPhone page action: its icon and label are centred in the button, also at the largest text size and in right to left.
- [x] **Tests:** a component test per app for a recipe in two, three and five cookbooks, and the E2E or Maestro flow that reads the cookbooks row follows. The page action is checked on the simulator, with screenshots.

## Comments

- Decided: `useShownCookbooks` (shared) holds the cap and the opened state; web and iPhone names stack, and iPhone's Manage is now centred beside a tall row.
- Cause: the Duo draws its own pill, and `GlassSurface`'s SwiftUI `Host` stayed out of the home-indicator safe area, painting 38 of 48 pt. `ignoreSafeArea="all"` fixes every glass surface; the pill's side padding is now symmetric. The iPhone's system accessory was already level.
- The E2E specs and Maestro flows needed no change (none files a recipe in more than one cookbook). `duo-bar-items` passed.
- Left: in right to left the Duo pill sits about 80 pt from Search instead of 12. The old build does the same (the side-bar RTL issue ticket 04 noted); height and centring are correct there.
- Review (standards: none; spec: 4). Fixed: Danish "+N mere" is now "+N flere". Rejected: resetting the opened state inside the hook, since both recipe screens are keyed on the recipe; a width cap on the Duo pill for long labels at the largest text size, which is as before and reads fine for "Add recipe". The glass change was walked through every caller and moves nothing.
- Open for Mike: at the largest text size the closed Duo's Recipes page clips its title and the meal chips, as before this ticket.
