# 02: Section Order as a Device Preference

**What to build:** the stored Section Order and the one function both apps draw from. See the spec, "Implementation Decisions".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `sectionOrder` is in `DevicePreferencesSchema`, with one list for phone and two columns for desktop, and the spec's defaults. Unknown names survive a write, and a broken value reads as the default.
- [ ] `HIDDEN_ITEMS` gains `ingredients`, `steps` and `source`.
- [ ] One pure function in `packages/shared-react/src/reader` turns the stored order, the defaults and the Hidden Items into the sections to draw. A never-placed section lands beside its default neighbours.
- [ ] The server's first-frame seed reads the same function, so the first frame is already in order.
- [ ] **Tests:** the unit cases from the spec's "Testing Decisions" 1.

## Comments
