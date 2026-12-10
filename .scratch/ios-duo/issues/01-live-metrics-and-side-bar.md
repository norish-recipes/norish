# 01: Live window metrics and side-bar clearance

**What to build:** every screen stays clear of the Duo's side bar, closed and unfolded, and layout follows folding live. This also adds the fold-split helper that later tickets use. See the spec, "The device" and "Implementation Decisions".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Window metrics are read live; nothing freezes them at launch (`lib/home-indicator.ts`, `lib/use-tab-scroll.ts`, `components/sheet.tsx`).
- [ ] On the simulator, find out whether iOS reports the side bar as a safe-area inset. Use it, or a measured inset keyed on window size, and note which in Comments.
- [ ] A shared helper says whether the window is unfolded-wide and where the fold is (width / 2).
- [ ] Tabs, the recipe screen, cook mode, Settings and sheets keep content clear of the side bar, closed and unfolded. Closed, cook mode's close button is no longer under the clock.
- [ ] Closed, a long step in cook mode shows in full.
- [ ] Check whether `app.json`'s portrait lock blocks unfolded landscape, and add only what is needed. Watch for the Search button stretching on unfold.
- [ ] **Tests:** unit tests for the helpers. Screenshots of each tab closed and unfolded on the Duo simulator. Normal-iPhone Maestro flows unchanged.

## Comments
