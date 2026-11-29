# 08: Completions on the keyboard in the mobile add-groceries sheet

**What to build:** Up to three grocery names in a bar on top of the keyboard while the name field of `apps/mobile/src/features/groceries/screens/add-groceries-screen.tsx` is focused, as picked on the canvas (`#artboard-IosAddGroceries`). The bar takes the row where the keyboard's own predictions would be: three plain names split by hairlines, on the keyboard's own background, so it reads as part of the keyboard. Nothing shows under the field. Tapping a name fills the field. See the spec, "Candidates and order".

**Design:** https://claude.ai/artifact/7QoJAYe5UwXTqKx9mv3oxo (direction A). Sizes, spacing and radii on the canvas are not to be followed exactly: use the app's own components and default sizes for consistency.

**Blocked by:** 01, 03, 04

**Status:** done

- [x] **The bar:** the add sheet's bottom row, after its body, which rides up onto the keyboard: up to three names split by hairlines, on the sheet's glass with no background of its own, each tap target 44 pt high. Not `InputAccessoryView`: React Native 0.88 deprecates it. iOS has no API for an app's own words in the keyboard's prediction bar, so the name field turns its predictions off (`autoCorrect={false}`, `spellCheck={false}`) and our row stands in for them.
- [x] **Android:** the same bottom row; nothing platform-specific.
- [x] **Candidates:** the household's grocery names (ticket 04), shown once a letter is typed; the bar is gone when nothing matches. Works offline from the warm set.
- [x] **Fill only:** the typed amount stays ("2 mi" → "2 milk"), nothing is added until the user adds it, the keyboard stays up.
- [x] **Accessibility:** each name is a button labelled with the whole fill ("Fill 2 milk").
- [x] **Tests:** a component test for the fill and the amount; device check on the iOS Simulator.

Offline, a grocery added and cleared since the last read is not offered until the names are read again online (accepted).

## Comments

- `CompletionBar` is the sheet's bottom row (`GrocerySheet`'s `keyboardBar` slot), fed by `useGroceryCompletions`; gone (no room taken) when nothing matches. `NameField`'s `completes` turns the keyboard's predictions off on the add sheet only.
- Device check on iPhone 18 Pro, light and dark: "2 mi" offers "milk", the tap fills "2 milk", adds nothing, keyboard stays, row and its room go. VoiceOver label "Fill 2 milk". The fit sheet keeps UIKit's own ~28 pt bottom inset, so the row sits that far above the keyboard's top edge, as every fit sheet's content does.
- Android was not run on a device.
