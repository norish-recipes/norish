# 09: Sign-in photo wall on the Duo and the web

**What to build:** board "Sign in · moving photo wall" and canvas page "Web sign-in".

**Blocked by:** 01

**Status:** done

- [x] The twelve CC0 photos from `.scratch/ios-duo/sign-in-photos.md` ship in both apps, resized for their slots.
- [x] Duo, unfolded: three columns of photos on the left, each drifting slowly the other way from its neighbour, and still with Reduce Motion (Reanimated, `useReducedMotion`). Today's form sits in a card on the right, with the logo above it. Closed, sign-in is as today.
- [x] Web from 1024 px: the same wall on the left (CSS, `prefers-reduced-motion`) and today's AuthFrame card on the right. Below 1024 px nothing changes. Sign up and the auth error page follow, since they share the frame. The margin drawings go.
- [ ] **Tests:** a web E2E signs in at 1280 px with the wall shown. A Maestro flow signs in on the unfolded Duo.
- [ ] **Before release (Mike):** open each StockSnap page once and confirm CC0. The site blocks automated reads.

## Comments

- 09: photos live per app, cropped to their slots from StockSnap's 960w files (no third copy): `apps/mobile/assets/sign-in/<title>@2x|@3x.jpg` (147x190/230 pt, JPEG q70, 1.1 MB) and `apps/web/public/sign-in/<title>.webp` (460x620, q70, 296 KB); the proxy now serves `/sign-in/` signed out.
- Web follows its board's four columns of three (fixed 250/310 px tiles, fluid width); the Duo has three of four. The margin drawings went at every width, with `Mark` and marks.css, now unused.
- Duo, unfolded: every signed-out screen shares `AuthLayout`, so Connect and the status screens get the wall too, centred in the right column; only Sign in / Sign up get the card (logo over it, "Sign in" / "Sign up" heading). Web dark keeps today's green logo.
- Tests box open: web E2E (`ai/sign-in-wall.e2e.ts`) passes, but Maestro cannot tap unfolded, so the unfolded sign-in was an agent-device walk; closed, `wrong-credentials` passed 3/3. `sign-out.yaml` fails closed at its second sign-in with and without this change (pre-existing).
- Review round 1: fixed all seven. Web columns size to their own photos (`items-start`; E2E checks each column is four loops tall, 3/3), photos moved to `/brand/sign-in/` with the proxy matcher back as it was, photo names once in `@norish/shared/lib/sign-in-photos` keyed by name in both apps. Duo: the wall only on Sign in / Sign up (`AuthLayout wall`), the drift pauses under a pushed screen and resumes in place, and the launch glide now travels sideways too, so it lands on Connect's brand (a 42 pt snap from the side-bar padding remained after the wall left, closed as well).
- Not fixed: the closed-Duo sign-out bug. Only with the Maestro account: after sign-out one form row (Password, or Email after a change) mounts at a stale native frame (0,0,160,38) while onLayout reports the right one. Any animation during that arrival triggers it (the arrival fade, a Reanimated or core `Animated` opacity, even a sibling curtain), and none is fine 7/7; the frame looks like Reanimated re-applying an outgoing view's props. Dropping the session-end fade would hide it but changes the designed motion, so it waits for Mike. `sign-out` still fails; `wrong-credentials` passed.
