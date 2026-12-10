# Recipe pages take their hue from the dish

One Dish Colour is extracted server-side with `sharp` from the primary image and stored on the recipe. The recipe page uses its hue and clamped saturation for the background and chips. Sections use the plain theme surface. Lightness, text, borders and accents remain theme-owned.

This does not reverse ADR-0020: the surfaces remain opaque.

## Considered options

- **Extracting in the browser on render** delays the colour, costs CPU on every open and cannot work until the image loads. Store the colour instead.
- **Using the extracted colour directly** makes contrast depend on the photograph. Use its hue with clamped saturation instead.

## Consequences

- A reader can choose the plain theme per Device Kind in Preferences. Recipes without a colour use that same theme.
- The colour is derived from the image, not Supplied Recipe Data, and does not travel in a Recipe Archive. The receiving instance extracts its own.
- Every path that introduces a primary image must compute its colour.
