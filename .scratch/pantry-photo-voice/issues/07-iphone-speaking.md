# 07: Speaking on iPhone, redone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the listening view as picked on the canvas. See the spec, "Speaking".

**Blocked by:** 01, 03, 06

**Status:** ready-for-agent

- [ ] The On-device Model reads the growing phrase while you talk, one reading at a time, and an older answer never replaces a newer one.
- [ ] Where it isn't ready, doesn't read the language or is switched off, the server's AI reads each finished phrase. Without either, or offline, the plain reading's rows show.
- [ ] Words start grey; the ones that became a food turn green (primary), the rest stay grey.
- [ ] A phrase being read, a read one, unused words and a failed reading each look as on the canvas, and VoiceOver says what matters without talking over the speaker.
- [ ] The language is a small round button left of the mic, showing its code ("EN"). It lists the languages the recogniser has and remembers the choice on the device. A language without its dictation files keeps today's line.
- [ ] A row the member touched is never replaced, as today.
- [ ] New strings in every locale. **Tests:** the hook with a faked recogniser and both readers; Maestro.
