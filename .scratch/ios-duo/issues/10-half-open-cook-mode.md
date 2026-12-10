# 10: Half-open cook mode

**What to build:** board "Cook mode · half open". Built from the hinge demo on the canvas page "How it was checked".

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] A small native module in `apps/mobile/modules/` reports posture (half open, open, closed) and angle from `UIHingeInteraction` / `onHingeChange`.
- [ ] Half open: the step sits in the top half, and the step's ingredients and the cook bar, with the running timer in it, sit in the bottom half, split at the fold. Close sits in the content's top right.
- [ ] Opening flat or closing goes back to ticket 06's layouts, live.
- [ ] **Tests:** a unit test of the posture-to-layout choice. On the simulator, run it half open if `agent-device` can set the posture; otherwise screenshot it on a device, and say which in Comments.

## Comments
