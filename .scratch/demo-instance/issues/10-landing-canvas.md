# 10: Canvas for the demo on the landing page

**What to build:** a Design canvas session, in its own session, where Mike picks a design for each of these:

- the "Try the demo" button next to the hero's existing button
- a section further down introducing the demo: no install, resets every hour, the iPhone app can connect once TestFlight is open

See the spec, "Landing".

**Blocked by:** none

**Status:** ready-for-human

- [x] Mike has picked a direction for the button and the section. The canvas id is recorded here.

**Canvas:** https://claude.ai/artifact/5sWJ1Uxed9VjyCqMc6Cd1J

- Round 1 (2026-11-30): heroes A/B/C, demo sections A/B/C. Mike picked hero B (the demo leads) and wants a TestFlight button and design too, since the landing, the demo and the first TestFlight build release together.
- Round 2 (2026-11-30): heroes B1 (demo + iPhone beta), B2 (+ self-host), B3 (dark TestFlight badge); TestFlight sections A (section B with two doors), B (own section with a QR code), C (two cards, browser and iPhone). The phones are stand-ins until ticket 15.
- Round 3 (2026-11-30): Mike picked hero B3, its badge reading "Join the beta on TestFlight" beside Try the demo, and TestFlight B. The real landing was built with them and rendered whole (light, dark, desktop, phone); that code is `../landing-draft.patch`.
