# 08: Settings in two panes

**What to build:** the Settings boards on "Duo designs". There is no selected-row highlight in the list.

**Blocked by:** 02

**Status:** ready-for-agent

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

