# 18: Check every address yt-dlp connects to

**What to build:** Norish checks a video's first address only (`parsers/videos.ts`, `isRefusedHost`). yt-dlp is a separate program and follows redirects itself, so a public address can send it to a private one. Reproduced on 2026-12-03 with two local servers and yt-dlp 2026.07.04: it followed the redirect, and a refusing proxy passed through `--proxy` stopped it. This closes that on every instance.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] A small HTTP proxy inside Norish (`node:http` and `node:net`, no new dependency), listening on a random loopback port. It handles plain requests and `CONNECT`, and dials through the lookup in `packages/shared-server/src/private-addresses.ts`, so the address checked is the address connected to (no DNS rebinding).
- [ ] Every yt-dlp run gets it through `--proxy`: metadata, video, audio and captions.
- [ ] Details that matter:
  - an address given as a number is checked too, as Node calls no `lookup` for it, and `CONNECT [::1]:443` parses
  - `Proxy-Authorization` is stripped before a plain request is forwarded
  - idle and connect timeouts, and it closes on server shutdown
  - `PRIVATE_ADDRESSES` gains `ff00::/8` and `64:ff9b:1::/48`
- [ ] It's skipped when:
  - an admin allows private addresses
  - the admin set a yt-dlp proxy, or `YT_DLP_PROXY` is set
  - the environment's own proxy covers both http and https: a non-empty `ALL_PROXY`, or both `HTTP_PROXY` and `HTTPS_PROXY` (either case). `childEnv` passes these on, and `--proxy` would override them and cut such an instance off. With only one of the two set, the other scheme must not go unchecked: the checkpoint is used and sends that one scheme on to the set proxy.

  In the proxy cases that proxy must do its own blocking. The docs say so.
- [ ] Only yt-dlp can use it: random credentials made at start, in the `--proxy` URL. They must be masked in errors, as `CREDENTIAL_OPTIONS` already does for `--proxy`.
- [ ] `NO_PROXY` and `no_proxy` are deleted from yt-dlp's environment while the checkpoint is used. Verified on 2026-12-03: with `NO_PROXY=*`, ffmpeg fetched an HLS segment past the proxy.
- [ ] **Tests:**
  - a redirect from an allowed address to a private one is refused, with the real yt-dlp binary where the suite has it
  - a name that resolves to a private address is refused over `CONNECT`
  - a connection without the credentials is refused
  - an HLS playlist with a segment on a private address is refused, with yt-dlp's own downloader and with ffmpeg (`ffmpeg-static` is installed), and with `NO_PROXY=*`
  - `Proxy-Authorization` doesn't reach the site
  - each skip case leaves the arguments as they are today
- [ ] **By hand:** one YouTube and one Instagram import still work. Over plain http ffmpeg used the proxy on 2026-12-03; check an https playlist too. If one gets past, use `--downloader m3u8:native`.
- [ ] One line in the 0.28.0-beta release notes.
