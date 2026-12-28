# 01: One new toast for the whole app

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish"), components **Web Toast · new** and **iOS Toast · new**, seen in frames 2.9, 2.15c, 3.1b, 6.2 and D.7. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** every toast on web and iPhone in the new look: a short title and at most one action, such as Undo or Retry.

**Blocked by:** none

**Status:** done

- [x] **Web:** changed in one place, the `Toast.Provider` in `apps/web/app/providers/base-providers.tsx` and the classes or render it takes, never at the ~146 calls. `showActionToast` (`apps/web/lib/ui/action-toast.tsx`) and `showSafeErrorToast` keep their signatures. The action stays on the title's line at every width.
- [x] **Web placement:** bottom right on desktop. On a phone, full width just above the bottom nav. While a bottom panel is open on a phone, at the top, so it never covers the panel's Add.
- [x] **iPhone:** `AppToast` (`apps/mobile/src/lib/platform/app-toast.tsx`) becomes the canvas's pill. It floats above the tab bar and the page's action button (Add items), and above a sheet's bottom while a sheet is open. On the Duo it sits over the content column, not under the side bar. The action takes taps over 44 pt.
- [x] One look for every severity, as the canvas draws it: no icon circle. A failure says so in its title ("Failed to add groceries"). A call that passes a description keeps it as a second, muted line.
- [x] One toast at a time, as now. An action toast stays 8 s, others 4 s. Tapping the action closes the toast and runs it once. Tap and swipe still dismiss on iPhone, and VoiceOver still announces the title.
- [x] Light and dark, and the web's reduced motion, as the app's other overlays.
- [x] **Tests:** the existing toast tests pass, plus one per app for the placement rule (phone with and without an open panel or sheet) and for the action running once. Update E2E selectors that read the old markup.

**Decided while writing, for Mike to veto:** the icon circle goes for every severity, and descriptions stay as a second line rather than every call being rewritten to a title only.

## Comments

- Action toasts default to 8 s in `showActionToast`; iPhone is now capped at one toast (heroui-native allowed three). No E2E or Maestro selector changed (`data-action-toast`, `id: toast` kept).
- The iPhone pill also rises above the keyboard, and on an unfolded Duo is 360 pt wide against the side bar. The action fill is `default`, as `thumb` vanishes on the opaque overlay.
- Signed-out screens keep the above-the-tab-bar height. Tapping a web toast over an open panel may still close the panel, as before (not checked).
- Not checked in a browser or on a simulator; light, dark and reduced motion rest on the tokens and HeroUI.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium), one re-review of the fix round.
- fix: open-panel count into a zustand store (79c1f7ec1); one shared `useKeyboardHeight` (f08a01ac8); `useToastPlacement` name (8f6d81c6d); lifted iPhone toast was outside its gesture parent's frame, untappable (b78356ace); Duo pill beside the side bar (fb6d1d3e2); web phone full width up to 768 px (eb9470c32); RTL closed Duo double inset, from the re-review (f07f48bd0).
- reject: docs and release note missing, ticket 13 writes them for the set; keyboard lift as scope creep, a toast under the keyboard can't be seen.
- open: light/dark, reduced motion, iPhone tap/swipe and Duo placement are checked on a browser and simulator in the final pass.

### Simulator pass (2026-12-28, iPhone 18 Pro and Pro Max, at 9bf1d0a8e)

- Seen: clear of the tab bar, Add items and the keyboard; long text wraps; a new toast replaces the old one; tap, swipe and dark mode work.
- Bug, to fix: with a sheet open (Add groceries), a toast's "View" opens the recipe underneath the sheet. Close then pops the pages behind and the sheet stays up.
- Noted, not changed: a toast still showing when the next sheet opens sits over that sheet's bottom rows until it goes (8 s for an action toast).
- Fixed (`2b32331a8`, `05107d4a1`): a toast's View closes what covers the page (a sheet, the barcode scanner, a Share Link's photo viewer), then opens the recipe; Back leaves nothing stuck. Over cook mode and a recipe's own viewer the recipe already opened on top. Re-review (Neon medium) found the first version could loop forever and close a page too many; it now tries once, two taps share one closing run, and the View is dropped if the member has moved on.
- For Mike to veto: View closes a sheet without asking, so text typed in it is lost. A sheet that is the app's very first screen closes to home and the View is dropped.
- Exit verify at `05107d4a1` (Haiku): cycles, format, lint, typecheck, tests (uncached) and build all exit 0.
- Mike, 2026-12-28: "Rest is fine" on the veto lines put to him: View closing a sheet without asking, and the dropped View tap, stand.
