# 12: Links open the app, and Mike's answers on saving

**What to build:** Share Links and share invites open in the mobile app with the panels the canvas drew, and three answers Mike gave on 2026-11-28 during the run. This closes the mobile checkboxes of tickets 06 and 07 and the invite entry point of ticket 08.

**Blocked by:** 10

**Status:** done; not yet seen on a device

Decisions (Mike, 2026-11-28):

- Links should open the app. A self-hosted server's own domain cannot be registered in the app for universal links, so "open by itself" is built as far as each platform allows: Android opens the app from the share or invite page through an intent link that falls back to the page; iOS shows an "Open in app" action on the page (a Smart App Banner once the app has an App Store id).
- Under the Everyone policy a reader can already see the recipe, so a Share Link page offers "Open recipe" (or "Open cookbook") to the original instead of "Save". The rule: when the reader may use the original, open it; otherwise save a copy.
- A saved copy carries the provenance note. Nothing of the recipe itself is left out of a copy.

- [x] **App:** `norish://share/<token>` opens the shared recipe, cookbook or planned recipe in the app, read-only, as the canvas drew it (`canvas.md`, "Share Link pages" and "Library and recipe page"): Save / Open copy as icon-only glass buttons beside the ⋯ button, Add to plan / Open plan on a planned recipe, Open recipe under the Everyone policy. Signed out, the app asks to sign in and returns to the link (ticket 08's held-link rule). A link to another server than the one the app is signed in to says so.
- [x] **Web page on a phone:** the share page and the invite page open the app: Android by an intent link with the page as its fallback; iOS by an "Open in app" action. Nothing changes on desktop, and nothing breaks for a reader without the app.
- [x] **Open recipe:** on web and mobile, a Share Link page offers "Open recipe" / "Open cookbook" when the reader may use the original, and saves nothing.
- [x] **Provenance note:** a saved copy keeps it.
- [x] **Tests and E2E:** the app's link routes; the Everyone-policy pill; a copy with its provenance note.

## Comments

- Link shape: the app mirrors the web paths, `norish://share/<token>`, `norish://share/<token>/recipes/<recipeId>` and `norish://invite/<token>`, each with `?server=<origin>` (`packages/shared/src/lib/app-links.ts`). A link whose origin is not the Server Address says "This link is for another server." and its token is never sent (`useLinkElsewhere`); the invite sheet does the same.
- Android needs a tap: Chrome's "Android Intents with Chrome" (developer.chrome.com/docs/android/intents) says Chrome doesn't launch an app for an intent "initiated without user gesture" or redirected from a typed URL, so a load-time intent never fires. Both phones get the same quiet "Open in app" control beside the language picker (the invite page: under its card); Android's href is `intent://…#Intent;scheme=norish;package=dev.norish.app;S.browser_fallback_url=<the page>;end`, so without the app Chrome stays on the page. Shown only on a phone UA (`Mobi` + iPhone/Android) at phone width outside `display-mode: standalone`; the app's own web views can't be told apart.
- Open recipe: `getShared`/`save` answer `{ kind, id: <original>, original: true }` when the existing "use" reach allows it (`canUseRecipe`, new `canUseCookbook`); `save` then copies nothing. `useSharedCopy` returns one `label`; planned recipes are unchanged.
- App screens reuse the recipe page and cookbook hero/cards: `sharedRecipeAsPage`/`sharedCookbookAsPage` adapt the public view, and `ShownPageRecipe` makes the page read nothing by id, convert nothing and grant no rights (`NoRightsContext`). The route hands the cookbook page in (features may not import each other). `shareLinks.getShared`/`publicConfig` are never persisted.
- Deviations: a link's recipe shows placeholder ingredient icons (the public view carries icon addresses, the app's icon takes a food id), and its photo, step images and servings number open no sheet; signed out, the web invite page redirects to sign-in before it can offer the app.
- Not done: nothing seen on a simulator or a phone (typechecked and unit-tested only); no Smart App Banner (no App Store id; a comment marks the place).

### Review round 1 (2026-11-28, range 25ef961c7..2a79a79e0)

The UI pass did not run: the disk filled (80 GB of build cache plus iOS build folders) and Docker stopped answering. It is repeated once Docker is back.

Standards:

- S1 fix: the recipe page asks "is this a Share Link view" in seven places; one capability on the shown context.
- S2 fix: the shared cookbook page rebuilds part of the cookbook page; `RecipeCard` takes an `href` that switches most of it off; no-op list props.
- S3 fix: the held-link pattern is one long regular expression; parse the link as a URL.
- S4 reject: the never-persisted key list is hand-kept by design.

Spec:

- P1 fix: the invite page redirects to web sign-in before it can offer "Open in app".
- P2 fix: in the app a shared recipe drops its ingredient icons; its photo, step images and servings sheet are switched off.
- P3 verify: Save, Add to plan and Open render through an iOS-only header mechanism; Android gets none.
- P4 fix: a timer started on a shared recipe stores the link's token in the timers store and in notification data.
- P5 fix: a link without a server skips the server check; a base path breaks the hand-over and is ignored by the comparison; token shapes are unchecked. Rejected: tokens in debug request logs (as decided for ticket 08) and the origin coming from the page's own address.
- P6 fix: a held link survives a change of server address on the sign-in screen.
- P7 fix: the app reuses a Share Link read for five minutes, so a revoked link can show again; a "not found" answer waits for cached data to clear; card actions in a shared cookbook run above the no-rights context.

Fix round 1 (0993bd531..fa68e402e): S1-S3, P1, P2, P4-P7 fixed. P3 needs no change here: every header action in the app (heart, menu, these) uses the iOS-only `unstable_headerRightItems`, so Android has none of them; an app-wide gap for Mike to know. Run without Docker (the disk had filled and Docker stopped answering): lint, typecheck, build and the web, mobile, shared and shared-react tests pass; the db, api, auth, queue, shared-server and trpc tests and all E2E specs wait for Docker. Still unseen on a device.

### UI passes 6 and 7 (2026-11-28, simulator and its Safari)

Pass 6 could not enter the app: the Release build crashed at launch (`useMobileSession` handed the callable auth client to a state setter; in since `102ea5489`). Fixed in `d424df0cc`, with `6f24805d4` (a signed-out share page asked for permissions and got a 401) and `575aa1271` (the ingredient controls ran past the card at phone width). Pass 7, at `575aa1271`:

- U1 fix (bug): a recipe card in a shared cookbook opens the normal recipe route and says "Recipe Not Found".
- U2 fix (bug): a used invite opens as new from the cached answer; only Accept says it was used.
- U3 reject: a link with no `server` says "This link no longer works." Only a hand-made link lacks it; it reads as any malformed link does.
- U4 fix: a path the app does not know shows Expo Router's "Unmatched Route" page with its Sitemap link.
- U5 no change: the household that made a link gets no button, as the canvas says.
- U6 fix: an open share screen keeps "Open recipe" after the policy took the original away.
- U7 verify: a hold with no movement moved a plan entry four days.
- U8 fix: "Open copy" and "Open plan" show the same icon side by side.
- U9 reject: the shared view leaves out the origin card. The share page shows no provenance on web either; the copy carries it.
- U10 fix: "Open copy" on a cookbook replaces the stack, so there is no way back.
- U11 verify: an empty round control at the top right of the sign-in card reached from an invite.
- U12 verify: entries of the other household's plan show an empty square where own entries show the photo placeholder.

Seen working: all three link kinds with Save, Open copy, Add to plan and Open plan; "Open recipe" under the Everyone policy; the read-only recipe screen; the held link and invite across sign-in and a wrong password; another server's link; the dropped link after a server change; the invite sheet and its refusals; "Open in app" from Safari into the app; the plan switch; a share ending while its recipe is open. Not reached: step images on a shared recipe, an expired invite.

UI fix round (`a49973341..c0d4e8570`): U1, U2, U4, U6, U8, U10, U11, U12 fixed; U1, U2, U4, U6, U8, U10 and U12 seen working on the simulator. U7 needs no change: a lifted entry near either end of the list moves because the list scrolls under it, as the drag has worked since `ebcc3a4c2` (2026-11-17).

### Review of the UI fix round (second model, `d527f818a..c0d4e8570`)

- V1-V3 fix: U11's fix made every cache clear cancel, reset and reread the shown reads. A reset brings a calendar range's seeded entries back, a read answering during the disk wipe is never saved, and a sign-out rereads protected reads signed out. Replaced in `279227873`: a clear removes every account's reads as before and leaves the server's public language list alone.
- V4 reject: an open web Share Link page keeps "Open recipe" after the policy changes. The page is outside the app and holds no live connection; the tap rereads, so nothing wrong opens.
- V5 fix: a recycled cell remembers a photo's failure (`c47632a72`).
- V6 fix in part: the header Back had no spoken label (`ef86a7324`). The cookbook keeps its own Back on every push, as the recipe page has since the mobile redesign.
- V7 open for Mike (older than this branch): a write of account A that fails after B became the applied owner can be queued in the Outbox under B (`outbox-link.ts`, `replay.ts`).

Nothing found in the callable state setter, the card menu, the invite read's lifetime, or the Share Link read under `readerScopedKeys`.
