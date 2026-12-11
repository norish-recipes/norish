# 10: Half-open cook mode

**What to build:** board "Cook mode · half open". Built from the hinge demo on the canvas page "How it was checked".

**Blocked by:** 06

**Status:** done

- [x] A small native module in `apps/mobile/modules/` reports posture (half open, open, closed) and angle from `UIHingeInteraction` / `onHingeChange`.
- [x] Half open: the step sits in the top half, and the step's ingredients and the cook bar, with the running timer in it, sit in the bottom half, split at the fold. Close sits in the content's top right.
- [x] Opening flat or closing goes back to ticket 06's layouts, live.
- [x] **Tests:** a unit test of the posture-to-layout choice. On the simulator, run it half open if `agent-device` can set the posture; otherwise screenshot it on a device, and say which in Comments.

## Comments

- 10 (646c17c65, 9bb307b2a, b0d5d3ff5, 3268ec1c6): `modules/hinge-posture` is a native view over `UIHingeInteraction` (iOS 27.1+); `HingeProbe` (mounted in cook mode) sets a posture mark that `useWindowLayout` passes to `windowLayout(…, posture)`. Elsewhere, and without the API or on Android, the posture stays "open".
- iOS half open upright: 669x951, top inset ~82, right inset 0 (no side bar). Rotating while Norish is in front left a stale 84 right inset and 0 top inset until a relaunch; rotating with Safari in front gives the right insets. Sideways half open reports the unfolded 951x669 window with the 84 side bar, so it keeps ticket 06's layout (the board draws only upright).
- Decided: half open splits only upright (`halfOpen: { fold }`, `cookSplit`). The ingredients go in two columns from fold + 40 to the bar, and the top half uses the short peek slots (`shortSteps`), because full peeks rose under the header.
- Run half open on the Duo simulator with `agent-device fold half-open` (scratchpad `device/t10/`). Checked: Close, the timer in the bar, paging, flat and closed live, half open again from closed, and the home and recipe screens unchanged. Maestro, closed: `duo-cook`, `duo-recipe`, `duo-bar-items` pass. Nothing left undone.
- Review round 1: fixed the cover screen's split (be36aa079), slots changing live on a step (24eb972a9), the flat half solid from the fold (eb081453b), a lone line at its column's width (de167c55a), the bottom peek in a short slot ending at the fold (44171290b), only cook mode re-rendering on posture (552051a6b), the posture reset by the last probe (6e386ebd9), one ingredients + fade pair (87088705f), the low side-bar rule once and the pager's `peeks` option (cfd9acafa), the flat half's height from the window rules (6a805e56e).
- Not changed: the unfolded first-frame jump. At AX XXXL the ingredients title is already under the measured header in the first frame cook mode paints (frames 30 ms apart, `device/t10-fix/ax-*-montage.png`).
- The peek sits at the bottom of its slot, as the unfolded layout's does, not directly under the step as the board draws it. Device walk and Maestro closed (`duo-cook` x3, `duo-recipe`, `duo-bar-items`) pass.
- Review finding (8e51445f2): the current step measures its room against the top slot it has, so half open step 1 (top slot 0) keeps its next-step peek until it passes 287.5 pt instead of 239.5 pt; with no slots at all the room is all while the step fits. Normal iPhone (96/96) and closed Duo (48/0) keep their values. Checked half open on Stuffed Peppers step 1 (`device/t10-room/`).
- Dropped on 2026-12-11 by the owner (no custom native module); the hinge module and the half-open cook layout are removed from the code.
