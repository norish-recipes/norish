# 08: Completions on the keyboard in the mobile add-groceries sheet

**What to build:** Up to three grocery names in a bar on top of the keyboard while the name field of `apps/mobile/src/features/groceries/screens/add-groceries-screen.tsx` is focused, as picked on the canvas (`#artboard-IosAddGroceries`). The bar takes the row where the keyboard's own predictions would be: three plain names split by hairlines, on the keyboard's own background, so it reads as part of the keyboard. Nothing shows under the field. Tapping a name fills the field. See the spec, "Candidates and order".

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency.

**Blocked by:** 01, 03, 04

**Status:** ready-for-agent

- [ ] **The bar:** React Native's `InputAccessoryView` on iOS, tied to the name field. iOS has no API for an app's own words in the keyboard's prediction bar, so the name field turns its predictions off (`autoCorrect={false}`, `spellCheck={false}`) and our bar takes that row.
- [ ] **Android:** `InputAccessoryView` is iOS-only. Show the same bar as the sheet's bottom row, directly above the keyboard.
- [ ] **Candidates:** the household's grocery names (ticket 04), shown once a letter is typed; the bar is gone when nothing matches. Works offline from the warm set.
- [ ] **Fill only:** the typed amount stays ("2 mi" → "2 milk"), nothing is added until the user adds it, the keyboard stays up.
- [ ] **Accessibility:** each name is a button labelled with the whole fill ("Fill 2 milk").
- [ ] **Tests:** a component test for the fill and the amount; device check on the iOS Simulator.

Offline, a grocery added and cleared since the last read is not offered until the names are read again online (accepted).
