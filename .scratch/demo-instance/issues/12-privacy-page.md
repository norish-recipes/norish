# 12: Privacy policy page

**What to build:** a short privacy page on the docs site, for App Store Connect. It says:

- the app collects nothing itself and talks only to the server you connect it to
- that server's administrator holds your data
- the Demo Instance throws away whatever visitors enter at every reset

See the spec, "TestFlight".

**Blocked by:** none

**Status:** ready-for-agent

- [x] Page live at a stable URL on the docs site, in English.
- [x] Docs build green.

## Comments

- URL: https://docs.norish.dev/privacy. Live means the page exists in docs source and builds.
- Checked mobile dependencies, plugins, networking, storage, permissions, fonts, and notifications.
- External images, sign-in providers, and opened links can contact other sites; the page states this.
