# 02: The Source row shows the site's icon

**What to build:** the Source row in the Info tab draws the site's icon in the globe's place, on the web (desktop, phone, shared link) and the iPhone (plain, closed Duo, unfolded Duo).

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] `creditValues` in `packages/shared-react` hands both apps the icon's address with the host; neither app works it out itself.
- [ ] The icon sits in the globe disc's place at its size and rounding, on white, in light and dark. While it loads, if it fails, or when there is none: the globe.
- [ ] The iPhone loads it through `serverImage` so it is cached like other server images and shows offline once seen.
- [ ] A shared link shows it signed out.
- [ ] **Tests:** unit tests of the row on both apps; web E2E where the harness can serve a fixture site (icon shown signed in and on a shared link, globe for a site without one); a look on the simulator in light and dark, screenshots kept.

## Comments
