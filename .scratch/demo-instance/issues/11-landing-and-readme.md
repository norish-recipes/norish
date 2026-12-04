# 11: Demo and TestFlight on the landing page and README

**What to build:** the hero buttons and the demo section picked in ticket 10, and one README line linking demo.norish.dev. The TestFlight button uses the public link from ticket 14. No credentials in either.

Start from `../landing-draft.patch`: hero B3 and the TestFlight B section (`components/sections/iphone.tsx`), as rendered on the canvas. The TestFlight link and the QR code are placeholders in it. The QR card is hidden on touch devices (`pointer-coarse:hidden`): phones and tablets get the button only.

**Blocked by:** 09, 10, 14, 15

**Status:** ready-for-agent

- [ ] Landing matches the picked canvas direction on desktop and phone widths.
- [ ] The TestFlight button opens the public TestFlight link.
- [ ] README line added.
- [ ] Landing builds green.
