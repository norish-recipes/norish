# 12: Links open the app, and Mike's answers on saving

**What to build:** Share Links and share invites open in the mobile app with the panels the canvas drew, and three answers Mike gave on 2026-11-28 during the run. This closes the mobile checkboxes of tickets 06 and 07 and the invite entry point of ticket 08.

**Blocked by:** 10

**Status:** ready-for-agent

Decisions (Mike, 2026-11-28):

- Links should open the app. A self-hosted server's own domain cannot be registered in the app for universal links, so "open by itself" is built as far as each platform allows: Android opens the app from the share or invite page through an intent link that falls back to the page; iOS shows an "Open in app" action on the page (a Smart App Banner once the app has an App Store id).
- Under the Everyone policy a reader can already see the recipe, so a Share Link page offers "Open recipe" (or "Open cookbook") to the original instead of "Save". The rule: when the reader may use the original, open it; otherwise save a copy.
- A saved copy carries the provenance note. Nothing of the recipe itself is left out of a copy.

- [ ] **App:** `norish://share/<token>` opens the shared recipe, cookbook or planned recipe in the app, read-only, as the canvas drew it (`canvas.md`, "Share Link pages" and "Library and recipe page"): Save / Open copy as icon-only glass buttons beside the ⋯ button, Add to plan / Open plan on a planned recipe, Open recipe under the Everyone policy. Signed out, the app asks to sign in and returns to the link (ticket 08's held-link rule). A link to another server than the one the app is signed in to says so.
- [ ] **Web page on a phone:** the share page and the invite page open the app: Android by an intent link with the page as its fallback; iOS by an "Open in app" action. Nothing changes on desktop, and nothing breaks for a reader without the app.
- [ ] **Open recipe:** on web and mobile, a Share Link page offers "Open recipe" / "Open cookbook" when the reader may use the original, and saves nothing.
- [ ] **Provenance note:** a saved copy keeps it.
- [ ] **Tests and E2E:** the app's link routes; the Everyone-policy pill; a copy with its provenance note.
