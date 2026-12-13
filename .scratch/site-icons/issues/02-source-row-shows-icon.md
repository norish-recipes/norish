# 02: The Source row shows the site's icon

**What to build:** the Source row in the Info tab draws the site's icon in the globe's place, on the web (desktop, phone, shared link) and the iPhone (plain, closed Duo, unfolded Duo).

**Blocked by:** 01

**Status:** done

- [x] `creditValues` in `packages/shared-react` hands both apps the icon's address with the host; neither app works it out itself.
- [x] The icon sits in the globe disc's place at its size and rounding, on white, in light and dark. While it loads, if it fails, or when there is none: the globe.
- [x] The iPhone loads it through `serverImage` so it is cached like other server images and shows offline once seen.
- [x] A shared link shows it signed out.
- [x] **Tests:** unit tests of the row on both apps; web E2E where the harness can serve a fixture site (icon shown signed in and on a shared link, globe for a site without one); a look on the simulator in light and dark, screenshots kept.

## Comments

- `creditValues` pairs the host with its icon. Each app keys its existing disc by that address and keeps the glyph until the image loads. The white background belongs to the image. The link still reads as Source and the host.
- The first three browser runs caught a WebP that finished loading before hydration. Next Image handles that case with eager loading and the original WebP. A unit test covers an already complete image.
- The browser fixture creates recipes through tRPC with two loopback hosts. The worker reads a declared SVG from one site and stores the WebP. The other site has no icon. All three repeats passed without retries on the signed-in desktop and signed-out phone Share Link. All six root checks exited 0 on `99d104914`.
- On iPhone 17 and the closed iPhone Duo, the transparent tomato icon and the globe occupied the same space in light and dark. The Duo showed the cached icon after relaunch with the server stopped. Screenshots are in the site-icons scratchpad.

2026-12-13, review findings:

- Non-null assertions in the E2E test: fixed in d17f91754.
- Web icon that failed before hydration showed as loaded: fixed in be27ecbea. The load handler counts an image with no pixels as failed.
- "Site without an icon" check passed before the worker visited it: fixed in 376617677. The fixture server records requests and the test waits for `/favicon.ico`.
- Missing unit tests (icon change, late error, iPhone shared link): fixed in 2f6435ddc. Added on both apps.
- No base path coverage: fixed in 42757c28c. The base-path project now loads the icon signed in under `/norish`, with the fixture site moved to `harness/site-icons.ts`.
