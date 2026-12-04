# 15: Landing phone shots from the iOS app

**What to build:** retake every phone picture on the landing from the iOS app instead of the web app at phone width, and rearrange which screen goes where to suit the picked hero and demo section (ticket 10). See the spec, "Landing".

- Take them on the simulator from the demo set (ticket 09), signed in as the demo account, so the landing shows what a visitor finds in the demo.
- Light and dark, in one session, so the screens tell one connected week as they do now.
- A clean status bar (`xcrun simctl status_bar override`), with nothing in a hover or pressed state.
- The phone frame in `apps/landing` takes the native aspect ratio, and `assets/screenshots/README.md` says how the shots are retaken.

This is a standing rule from now on: every phone screenshot (landing, README, docs) is the iOS app. The canvas stand-ins stay as they are.

**Blocked by:** 09, 10

**Status:** ready-for-agent

- [ ] Every phone on the landing is an iOS app capture, light and dark.
- [ ] The screenshots README describes the new capture run.
- [ ] Landing builds green.
