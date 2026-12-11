# 08: Settings in two panes

**What to build:** the Settings boards on "Duo designs". There is no selected-row highlight in the list.

**Blocked by:** 02

**Status:** done

- [x] Unfolded: today's Settings list on the left and the picked page on the right, split on the fold. Back leaves Settings.
- [x] Page actions ("Add token", "Create key") are the glass action in place of the full-width pill (`settings-page.tsx`).
- [x] Sheets don't change. Closed is today's stack, clear of the side bar.
- [x] Deep links `norish://settings/<name>` open the right page in the right pane.
- [ ] **Tests:** a Maestro flow on the Duo opens three pages unfolded and one closed.

## Comments

- 08 (966886d9f, 28a86607b, e4f086c0b): unfolded, `SettingsStack` draws today's list as a left pane (20-435, title drawn where iOS puts the native one) beside the one Stack, whose pages sit in the right column; the tree stays the same across folds so the stack never remounts. A row swaps the page (`router.replace`), `/settings` opens on Profile, and Back (`hooks/use-settings-back.ts`, also on Content) leaves Settings.
- Page actions take the shell's `PageAction` shape; `PageActionBarItem` takes an `action`, so Add token / Create key are the glass item wherever there is a side bar (closed too). Off the Duo the pill is unchanged.
- Seen, not changed: iOS puts the native page title at y 48 on the first page a stack shows and at y 41 after a swap (the list's drawn title is at 41, as the boards). Folding closed after a swap leaves the page alone in the stack, so its Back leaves Settings.
- Tests box open: `maestro/duo-settings.yaml` passes closed (3 of 3; `settings-open`, `settings-api-key`, `settings-token-delete` also pass closed). Unfolded is the agent-device walk in scratchpad `device/t08/` (Maestro's taps miss there).
- Review round 1 (a91934a19, 132487b47, b363844a1, 70096131e, 26ee45edd): the Settings stack anchors on `index`, which stays under every page (unfolded it draws nothing and pushes Profile when focused; swipe-back is off there), so closed Back always reaches the list after any folds or links. Unfolded Back goes home when a link opened Settings (`backOrHome`, shared with `closeSheet`).
- Content runs to 867 through `endBleed`; the pane geometry is `listPane` in `window-layout.ts`; `SettingsPane` and `SettingsPage` share one scroll. The page title now sits at y 48 on every page, swaps included (no page is ever the stack's first); the drawn list title stays at 41.
- Device: cold `norish://settings/tokens` Back goes home; three swaps, fold, Back shows the list, Back leaves; closed push, unfold, fold, Back shows the list; Add token both ways, swipe-down still closes it. Maestro `duo-settings` 3/3 closed, `settings-open` passes. Shots in scratchpad `device/t08-fix/`.
- Review round 2 (f148e2c81, 48b66a58b): a row pushes while `index` is on top. Unfolded Settings opened on a blank pane under an "index" header for ~0.5 s, as native holds a nested push until Settings has slid in; the `index` screen now draws Profile and the held push swaps it with no animation.
- Device: open from the app, cold `/settings` and `/settings/tokens`, unfold on the bare list, fold and Back all pass; Maestro `duo-settings` and `settings-open` pass closed. Shots in scratchpad `device/t08-fix2/`.
