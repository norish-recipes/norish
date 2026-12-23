# 08: Speaking on the web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the mic and listening view in the web's Add to pantry. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** ready-for-agent

- [ ] The mic shows in a secure context with a microphone, where the server transcribes; disabled offline with its reason.
- [ ] The browser cuts a clip at each pause and at stop, so fast talk loses no words at a cut; phrases stay in the order said.
- [ ] Words start grey; the ones that became a food turn green (primary), the rest stay grey.
- [ ] Transcribing, reading, nothing heard and failed look as on the canvas. The microphone is off as soon as the view closes.
- [ ] The language is a small round button left of the mic, showing its code ("EN"), remembered on the device.
- [ ] New strings in every locale. **Tests:** units for the cuts; E2E with Chromium's fake microphone.
