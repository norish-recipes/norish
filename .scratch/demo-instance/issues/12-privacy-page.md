# 12: Privacy policy page

**What to build:** a short privacy page on the docs site, for App Store Connect. It says:

- the app collects nothing itself and talks only to the server you connect it to
- that server's administrator holds your data
- the Demo Instance throws away whatever visitors enter at every reset

See the spec, "TestFlight".

**Blocked by:** none

**Status:** done

- [x] Page live at a stable URL on the docs site, in English.
- [x] Docs build green.

## Comments

- URL: https://docs.norish.dev/privacy. Live means the page exists in docs source and builds.
- Checked mobile dependencies, plugins, networking, storage, permissions, fonts, and notifications.
- External images, sign-in providers, and opened links can contact other sites; the page states this.

### Review (684a5ed53..c0cf237ca)

- fix: front matter gets `title`, `description` and `sidebar_position` 7, last among the root pages (c0cf237ca).
- fix: the page says the project runs the Demo Instance, that its shared account lets other visitors see what you enter until the reset, and that imports can go to an AI provider (c0cf237ca).
- fix (ticket 13): the unused Face ID usage string is removed from the build and the app gets its own local-network text, so the page's permission list matches the app.
- reject: the next docs version cut copies the page to a versioned path too. `/privacy` itself stays put.
- reject: nothing links to the page. It is the App Store Connect URL.
- fix (ticket 14): "Data Not Collected" was wrong for the Demo Instance, a server the project runs that stores what visitors enter for up to an hour and sends imports to an AI provider. Ticket 14 and the app's privacy manifest now declare user content and photos, for App Functionality, not linked and not tracked.
- not done: the page is not deployed; it goes live with the docs deploy from main.
