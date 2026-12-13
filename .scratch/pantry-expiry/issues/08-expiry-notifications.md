# 08: Expiry notifications on iPhone

**What to build:** "Bread and milk expire tomorrow" at 09:00 the day before. See the spec, "Notifications".

**Blocked by:** 03

**Status:** done

- [x] A pure planner, from Pantry entries and the current time, one notification per day with something expiring, and a sync that cancels and schedules the difference. It never touches a timer's notification, and the timers' sync never touches these.
- [x] Planned again on every change the spec names. Signing out or changing household cancels what no longer belongs.
- [x] iOS is asked once at the two moments the spec names, not while signed out and not with the switch off.
- [x] The switch in the app's Preferences, a Device Preference, on by default. It isn't shown on the web.
- [x] A tap opens the Pantry, also from a cold start. A timer's tap still opens cook mode.
- [x] Names in the app's language, and a sentence that reads well for one food, two and many, in every locale.
- [x] **Tests:** the planner (several entries on one day, after 09:00, the limit of 30, an expired entry, a clock change), the ask, and both kinds of tap.

## Comments

- The shared planner groups distinct display names in locale order and schedules only future local mornings, up to 30. Tests cross both clock changes in Amsterdam and New York.
- The switch is the Device Preference `pantryExpiryReminders`, on by default and shown only on the iPhone. Stored blocks read the default, so there is no migration. An older server refuses the write and the switch goes back.
- Nothing is planned until the cached Pantry is the current household's: after a change it counts as unread until the Offline Cache empties it. The change also clears the former household's scheduled and delivered reminders.
- The first settled read and a dated save on the phone (a queued one too) can ask. Timers and reminders share the ask, the foreground hook and the cancelling by prefix.
- One listener in `apps/mobile/src/lib/notification-taps.ts` opens every tap. A reminder goes the way the Pantry's link does, so an open sheet leaves first. A timer opens cook mode as before.
- One food takes a form that doesn't depend on its number ("Expires tomorrow: eggs"); two and more keep their sentence. I wrote all 19 locale variants.
- No device run for this ticket. Check the prompt, delivery, cold launch, a tap over an open sheet and the switch's layout on an iPhone.

### Gatekeeper, 2026-12-14: review of `c3ada78ab..14685890d`

Implemented by Astra 6.3 (medium). Standards review by Haiku, spec review by Opus (medium; planner run in Amsterdam, New York, Kolkata and Lord Howe, correct on clock-change days).

Fix:

- F1 (spec + standards, high): the switch is a name in the Hidden Items list, not a Device Preference. It becomes a declared phone-kind key in `DevicePreferencesSchema`, read like the others.
- F2 (spec, high): the shared ask now also tests `status !== "undetermined"`, which on Android 13+ reports denied before anyone was asked, so a timer never asks. The test goes.
- F3 (spec, high): one food with a plural name reads wrong ("Eggs expires tomorrow", "Eggs is nog tot morgen houdbaar"). The one-food sentence takes a form that doesn't depend on the name's number, in every locale where it did.
- F4 (spec, medium): a tap navigates straight to the Pantry and leaves an open sheet up. It goes the way `redirect-link.ts` does.
- F5 (spec, medium): after a household change the former household's list can be planned under the new household until the new read lands. Nothing is planned from a list that isn't the current household's.
- F6 (spec, high): no test for `usePantryNotifications` (planned again on a Pantry change, the switch, foreground) or `usePantryDateSaved` (online save, queued save, stale edit).
- F7 (spec, high): the switch's test never renders the switch. On by default and toggling get tested.
- F8 (spec): exactly 09:00:00 gets a planner test.
- F9 (standards): `clearPantryNotificationsExcept` copies `cancelTimerNotifications`; one helper that takes the prefix.
- F10 (standards): the foreground listener is written twice; one hook for timers and reminders.
- F11 (standards): the planner re-implements `addDays` (`packages/shared/src/lib/helpers.ts`).
- F12 (standards): `askTimerNotifications` only passes through; callers use the shared ask.
- F13 (standards): the tap listener lives in the recipe timers' hook and now routes Pantry taps too; it moves to `apps/mobile/src/lib` and routes by kind. `usePantryPermission` moves out of the generic permission file to the groceries feature.
- F14 (standards): the first letter is capitalised by hand; it uses the locale's rule if it doesn't already.

Rejected:

- A saved date already in the past also asks for permission. The spec's "when a dated entry is first saved" allows it, and asking is harmless.
- `useDevicePreference` returns `[value, set, isRead]` (standards, primitive obsession): a three-part tuple as React's own hooks return; a judgement call.
- `usePantryPermission(household, enabled, dated)` as a data clump: three arguments used once.
- "b" and "B" are both named: they are two foods' display names.

For Mike: changing the phone's time zone without opening the app leaves the old 09:00 until the next foreground. Nothing was run on a device.

### Gatekeeper, 2026-12-14: closed at `976c18800`

- Fix round by Opus (medium), `c22ff1051..976c18800`, 8 commits. Re-review by Opus (high): Astra 6.3 ran out of quota as its re-review started and Gemini was still out, so this round has no review from another model family. F1 to F14 fixed; the three claims about the new preference (no migration, the 0.28 app keeps working, an older server reads "on") checked against the server code.
- Exit verify (Haiku) at `976c18800`: `deps:cycles`, `format:check`, `lint`, `typecheck`, `test:run`, `build` all exit 0.
- Carried to the final pass (`../final-pass.md`): Dutch "Ijs" at the start of the sentence; five behaviours no test covers (a dated save asks, standing reminders survive until the switch is read, planned again on a new day and on the permission answer, the switch hidden off the iPhone, a launch tap).
- Range `c3ada78ab..976c18800`, 12 commits. 14 findings fixed, 4 rejected. Nothing run on a device.
