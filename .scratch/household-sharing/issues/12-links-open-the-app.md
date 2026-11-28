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
