# 08: Completions on the keyboard in the mobile add-groceries sheet

**What to build:** Up to three grocery names in a bar on top of the keyboard while the name field of `apps/mobile/src/features/groceries/screens/add-groceries-screen.tsx` is focused, as picked on the canvas (`#artboard-IosAddGroceries`). The bar takes the row where the keyboard's own predictions would be: three plain names split by hairlines, on the keyboard's own background, so it reads as part of the keyboard. Nothing shows under the field. Tapping a name fills the field. See the spec, "Candidates and order".

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency.

**Blocked by:** 01, 03, 04

**Status:** done

- [x] **The bar:** on the keyboard itself, through `react-native-keyboard-controller`'s `KeyboardExtender` (the field's input accessory on iOS, where iOS 26 and later draw it as a glass capsule just above the keys): up to three names split by hairlines, each tap target at least 44 pt high (it grows with the text size). Nothing shows in the sheet. iOS has no API for an app's own words in the keyboard's prediction bar, so the name field turns its predictions off (`autoCorrect={false}`, `spellCheck={false}`) and our row stands in for them.
- [x] **Android:** the same `KeyboardExtender` (there a sticky view on the keyboard's background, fading with the keyboard); nothing platform-specific.
- [x] **Candidates:** the household's grocery names (ticket 04), shown once a letter is typed; the row is on the keyboard whenever the name field has it, empty or not, so the keyboard and the sheet keep their height as names come and go, and goes with the keyboard. Works offline from the warm set.
- [x] **Fill only:** the typed amount stays ("2 mi" → "2 milk"), nothing is added until the user adds it, the keyboard stays up.
- [x] **Accessibility:** each name is a button labelled with the whole fill ("Fill 2 milk").
- [x] **Tests:** a component test for the fill and the amount; device check on the iOS Simulator.

Offline, a grocery added and cleared since the last read is not offered until the names are read again online (accepted).

## Comments

- First built as the sheet's bottom row; it read as loose text about 28 pt above the keyboard, so it moved onto the keyboard.
- `CompletionBar` wraps the row in `KeyboardExtender`, placed in the add sheet's `field` (absolute, so its place in the sheet takes no room); `KeyboardProvider` is at the app root. The extender attaches to the field that starts editing while it is mounted, and the add form's only field is the name field, so no focus state is kept. `NameField`'s `completes` turns the keyboard's predictions off on the add sheet only.
- Empty row kept: hiding it per keystroke re-attaches the accessory (`reloadInputViews`), which moves the keyboard and the sheet on it.
- Device check on iPhone 18 Pro (iOS 27), light and dark: "2 mi" offers "milk" on the keyboard, the tap fills "2 milk", adds nothing, keyboard stays; the sheet holds still while typing; the row goes with the keyboard; the edit sheet, Search tab, a Settings field and the import-link sheet show no row and behave as before. On iOS 26+ the library draws the row as its own glass capsule about 10 pt above the keys (inset 20 pt each side), not flush like the system's prediction row; with nothing to offer it is an empty capsule. Its tint is set when it is first made, so switching the theme with the sheet open keeps the old tint until the sheet reopens.
- Android was not run (no emulator on this machine).
