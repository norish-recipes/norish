# 09: The On-device Model

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** at each pause the On-device Model rereads the phrase and its rows replace the plain reading's. See the spec, "The On-device Model" and "The Device Preference", and ADR-0046.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] `@react-native-ai/apple` in one module of the iPhone app, with its Expo polyfills; nothing else imports the AI SDK.
- [ ] Instructions in code; a schema for food, amount, unit and date; a two-week calendar in the app's language; a failed or invalid answer keeps the plain reading.
- [ ] The warning line only for Apple Intelligence off or still downloading.
- [ ] `pantryOnDeviceModel` Device Preference, on by default, its switch in the app's Preferences only where the model can run. No server AI setting reaches it.
- [ ] `AGENTS.md`'s AI boundary gains a line for this module.
- [ ] New strings in every locale. No patch or local native module.
- [ ] **Tests:** units for checking the answer, the calendar and the fallback, with the model faked.

## Comments
