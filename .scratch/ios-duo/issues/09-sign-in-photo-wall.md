# 09: Sign-in photo wall on the Duo and the web

**What to build:** board "Sign in · moving photo wall" and canvas page "Web sign-in".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The twelve CC0 photos from `.scratch/ios-duo/sign-in-photos.md` ship in both apps, resized for their slots.
- [ ] Duo, unfolded: three columns of photos on the left, each drifting slowly the other way from its neighbour, and still with Reduce Motion (Reanimated, `useReducedMotion`). Today's form sits in a card on the right, with the logo above it. Closed, sign-in is as today.
- [ ] Web from 1024 px: the same wall on the left (CSS, `prefers-reduced-motion`) and today's AuthFrame card on the right. Below 1024 px nothing changes. Sign up and the auth error page follow, since they share the frame. The margin drawings go.
- [ ] **Tests:** a web E2E signs in at 1280 px with the wall shown. A Maestro flow signs in on the unfolded Duo.
- [ ] **Before release (Mike):** open each StockSnap page once and confirm CC0. The site blocks automated reads.

## Comments
