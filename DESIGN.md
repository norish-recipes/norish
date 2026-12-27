---
name: Norish
description: White cards on warm paper, one green, and the food as the colour.
colors:
  accent: "oklch(46.37% 0.0828 150.36)"
  accent-foreground: "oklch(99.11% 0 0)"
  accent-text: "oklch(46.37% 0.0828 150.36)"
  accent-text-dark: "oklch(74% 0.11 150)"
  background: "oklch(96.4% 0.016 88)"
  background-dark: "oklch(18% 0.009 80)"
  surface: "oklch(100% 0.0008 150.36)"
  surface-dark: "oklch(23.5% 0.008 80)"
  surface-secondary: "oklch(91.2% 0.013 86)"
  surface-secondary-dark: "oklch(26.4% 0.008 80)"
  surface-tertiary: "oklch(86.2% 0.014 86)"
  surface-tertiary-dark: "oklch(33.8% 0.009 80)"
  default: "oklch(93% 0.014 86)"
  default-dark: "oklch(27.4% 0.008 80)"
  foreground: "oklch(21.03% 0.0015 150.36)"
  foreground-dark: "oklch(99.11% 0.0015 150.36)"
  muted: "oklch(52.5% 0.012 80)"
  muted-dark: "oklch(71.5% 0.011 80)"
  border: "oklch(89.5% 0.012 86)"
  border-dark: "oklch(31% 0.008 80)"
  chrome: "oklch(27.4% 0.008 80)"
  chrome-dark: "oklch(93% 0.014 86)"
  chrome-foreground: "oklch(99.11% 0.0015 150.36)"
  warning: "oklch(78.19% 0.159 59.91)"
  warning-foreground: "oklch(21.03% 0.0059 59.91)"
  warning-ink: "oklch(45% 0.11 60)"
  danger: "oklch(65.32% 0.2335 13.32)"
  danger-foreground: "oklch(99.11% 0 0)"
  cooking-prep: "oklch(78.19% 0.159 59.91)"
  cooking-cook: "oklch(73.29% 0.1941 138.39)"
  nutrition-carbs: "oklch(58.82% 0.1533 253.28)"
  household: "oklch(89% 0.06 40)"
  household-foreground: "oklch(42% 0.09 40)"
typography:
  display:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.3333
  title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.5556
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4286
  caption:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.6667
  fact:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
  landing-body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
  landing-title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.022em"
  mono:
    fontFamily: "Fira Code Variable, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4286
rounded:
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  3xl: "24px"
  4xl: "32px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  button-tertiary:
    backgroundColor: "{colors.default}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  chip-naming:
    backgroundColor: "{colors.default}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  chip-warning:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.warning-foreground}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    padding: "8px 12px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.3xl}"
    padding: "16px"
  list-row:
    typography: "{typography.body}"
    padding: "0 16px"
    height: "48px"
  navbar:
    backgroundColor: "{colors.surface}"
    rounded: "40px"
    padding: "0 16px"
    height: "64px"
  nav-phone:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.chrome-foreground}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "48px"
---

# Design System: Norish

This file covers the shared theme, the web app and the landing. The iPhone app has its own [DESIGN.md](apps/mobile/DESIGN.md) for what differs there. The code wins where this file differs: the tokens live in [heroui-theme.css](tooling/tailwind/heroui-theme.css) and the web rules in [globals.css](apps/web/styles/globals.css).

## Overview

**Creative North Star: "The Kitchen Table"**

A warm table with white plates on it, and the food as the colour. The ground is warm paper: beige in light, warm brown in dark. On it sit plain white cards that hold one thing each. Text is neutral and dark, and a single green marks what you can do next.

The app is used every day, by everyone in the household, in a kitchen or a shop. So it stays calm and familiar: soft shapes, one typeface, the same control in the same place. Food photos and the dish's own hue bring the strong colour.

Norish never looks like a grey SaaS dashboard, a rustic cookbook, a gamified app or a generic AI-made app.

**Key Characteristics:**

- White cards on a warm ground, in one step of depth.
- One green for actions and selection.
- Controls are pills; containers are rounded rectangles.
- Inter for everything.
- Opaque surfaces on the web, never blur.

## Colors

Warm ground, neutral ink, one green. Dark values carry a `-dark` suffix here; in code one token holds both, and the theme picks.

### Primary

- **Norish Green** (`accent`, #336640): primary buttons, the active tab on a phone, ticked checkboxes, active filter chips and the focus ring. On the web it also writes most green text: the current page, amounts and units, step numbers. The same in light and dark.
- **Norish Green, as text** (`accent-text`): a lighter green for text in dark (#76be86), the same green in light. The iPhone app and the landing use it; the web app does in a few places.

### Secondary

Each of these has a fixed job.

- **Apricot** (`warning`, `cooking-prep`): allergy chips, real caution, and preparation time. As text on a card it becomes **Burnt Apricot** (`warning-ink`), as on "Expires tomorrow".
- **Fresh Lime** (`cooking-cook`): cooking time. It is also HeroUI's `success`, which is not a brand colour.
- **Berry Red** (`danger`): deleting, removing, errors, and what has expired. Mostly in its soft form: 15% tint with a darker label.
- **Blue** (`nutrition-carbs`): carbs, and the chip on a running background job.
- **Clay** (`household`, `household-foreground`): the mark on something that belongs to another household.
- Nutrition reuses these hues: apricot for calories, blue for carbs, lime for fat, red for protein.
- A store has a colour its household picked. It paints that store's dot and checkboxes only.

### Neutral

- **Warm Paper** (`background`, #f8f3e7): the page.
- **White Plate** (`surface`, #ffffff): cards, fields, the desktop navigation bar.
- **Linen** (`default`, #ece7de): quiet buttons, resting chips, the track of a tab switch.
- **Linen, deeper** (`surface-secondary`, `surface-tertiary`): notes, empty slots and hover grounds.
- **Ink** (`foreground`, #181918): text and icons.
- **Warm Grey** (`muted`, #6e6a63): descriptions, dates, counts, resting icons.
- **Edge** (`border`, #e0dcd4): card outlines and dividers.
- **Table Edge** (`chrome`): the phone's floating navigation. It takes the opposite theme's ground, so it is dark in light and light in dark.

### Named Rules

**The White Plate Rule.** The page is warm and the card is pure white. Never warm the card: the difference is what lifts it.

**The Colour Has a Job Rule.** A chip that names something (a tag, a cuisine, a time) is Linen, or green when active. Only a chip that reports a condition (an allergen, an expiry) takes a colour of its own.

**The Green Text Rule.** On the web, green text matches the screen it is on, which is mostly `accent`. In dark that has a contrast of 2.5:1 on a card, against 7.6:1 for `accent-text`. It stays as it is for now, so don't change it in passing.

**The Dish Hue Rule.** A recipe page takes its ground and chips from the photo's hue. Lightness, cards, text and green stay the theme's ([ADR-0023](docs/adr/ui/0023-recipe-pages-take-their-hue-from-the-dish.md)).

## Typography

**Display and Body Font:** Inter Variable (with system-ui, sans-serif)
**Mono Font:** Fira Code Variable, for tokens, keys and code only

Weight and size carry the hierarchy, never a second typeface.

### Hierarchy

- **Display** (700, 36px, 1.25; 30px on a phone): a recipe's name.
- **Headline** (600, 24px, 32px line): a page's or section's title, such as "Today" and "Your library".
- **Title** (600, 18px): a panel's title. A recipe card's name is 600 at 16px, 14px on a phone.
- **Body** (400, 16px): recipe steps, ingredients, list rows and settings descriptions. Cooking mode raises a step to 24px, 30px from `md`.
- **Label** (500, 14px): buttons, tabs, details under a name.
- **Caption** (500, 12px): chips. Facts on a recipe card go down to 11px.
- **Section heading:** 600 in Warm Grey, 14px in a card, 12px uppercase in a panel.
- **Landing headings** (600, `clamp(2.75rem, 6vw, 4.5rem)` in the hero, -0.022em): key words in green. Tile titles are 32px, 28px on a phone, and landing text is 17px.

Numbers that change or line up use tabular figures. Arabic gets no letter-spacing.

### Named Rules

**The One Family Rule.** Inter, everywhere. The Fraunces heading on the sign-in and sign-up cards is a leftover to clean up, not a pattern to copy.

## Layout

- One column of content, at most 1280px wide, with 16px at the sides and 24px from `md`.
- Two breakpoints do most of the work: `sm` (640px) grows controls and cards a little, `md` (768px) swaps the phone's bottom navigation for the top bar.
- Spacing steps by 4px: 8px inside a control or between buttons, 12px between a row's parts, 16px inside a card, 20px between a panel's sections, 24px between blocks.
- A desktop page uses the full width. A recipe is two columns: ingredients beside photo and steps.
- Text lengths vary across 20 locales, so controls grow with their label, and layouts mirror for Arabic.
- Content that runs behind the phone's floating controls gets enough room at the end to clear them.

## Elevation & Depth

Mostly tone: a white card on warm paper, plus a very small shadow. In dark there is no card shadow; the lighter card does the work. Only things that float over content get a real shadow.

### Shadow Vocabulary

- **Card** (`0 2px 4px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.06), 0 0 1px rgba(0,0,0,.06)`): cards and fields. None in dark.
- **Overlay** (`0 2px 8px rgba(0,0,0,.06), 0 -6px 12px rgba(0,0,0,.03), 0 14px 28px rgba(0,0,0,.08)`): panels, menus, popovers, dialogs, toasts. In dark, a thin light inner edge.
- **Floating bar** (`0 8px 28px -10px rgba(0,0,0,.3)`): the navigation bars, in both themes.

### Named Rules

**The Opaque Rule.** Nothing on the web pretends to be glass: no blur and no see-through fills on a surface ([ADR-0020](docs/adr/ui/0020-norish-does-not-fake-glass.md)). A dimmed backdrop behind a panel is fine. A control on a photo is a solid disc; on full-screen media it is near-black.

## Shapes

Soft and round, with thin warm edges (1px) and no hard corners.

- **Full pill:** buttons, fields, chips, tabs, menu rows, navigation, avatars, checkboxes.
- **24px:** cards, dialogs, popovers.
- **16px:** a panel's top corners, text areas, notes, list-view recipe cards.
- **12px:** a bordered list of rows, tooltips.
- **8px:** skeleton bars.

**The Pill Rule.** What you press or type in is a pill. What holds content is a rounded rectangle.

## Components

HeroUI v3 is the base. Use its component, then a shared Norish one from [components/shared](apps/web/components/shared), before drawing anything new. A HeroUI component new to the app needs its line in [heroui.css](apps/web/styles/heroui.css).

### Buttons

Plain, short and the same everywhere.

- **Shape:** pill, 36px high (40px below `md`), 16px sides, at least 112px wide with a label.
- **Content:** always a leading 16px solid icon, then one short word: Save, Add, Cancel.
- **Primary:** Norish Green with white text, for the main action of a page, card or panel.
- **Tertiary:** Linen with Ink, for Cancel, Edit and Share.
- **Danger soft:** a red tint with a dark red label, for Delete and Remove. **Reset** uses the same recipe in apricot.
- **States:** hover shifts the fill slightly, press scales to 0.97, focus draws a 2px green ring with a 2px gap, disabled is 50% opacity.
- **Footer order:** the destructive button at the start, the rest together at the end, primary last. If the labels don't fit, the destructive one drops to its icon.

### Chips

Small pills, 12px text, 8px sides.

- **Naming:** Linen with softened text. On the bare page rather than a card, it turns white.
- **Active filter:** green with white text.
- **Allergy:** apricot, and it comes before other tags.

### AI actions

An AI action in a menu or an admin button has a sparkle icon and pink-to-indigo gradient text (`cssAIGradientText`). It is a leftover, not a pattern to copy: a new AI action keeps the sparkle and takes the normal button or menu colours.

### Cards

- 24px corners, white, card shadow, 16px padding and 12px between parts.
- **Recipe card:** a photo to the edges, then the name, one line of description and a row of facts above a divider. A round white button for more actions sits on the photo.
- **Settings card:** an icon and title in one row, a one-line description, then the controls. Longer help goes behind an info button.

### Lists

A bordered frame with 12px corners and a divider between rows. A row is 48px high, or 60px with a second line in Warm Grey. A row that opens something ends in a chevron. Hover tints the row with 40% Linen.

### Inputs

- White pill with the card shadow and no border, 16px text on a phone and 14px from `sm`. In a panel or card, the fill is Linen without a shadow.
- **Focus:** a 2px green ring. **Error:** a 1px red outline with a message under it. **Disabled:** 50% opacity.
- **Tab switch:** a Linen track with a white pill behind the picked tab. In a page header it is as tall as the button beside it: 28px, 32px from `sm`.
- **Checkbox:** round, 24px, green when ticked, or the store's colour on the grocery list.

### Navigation

- **Desktop:** a floating white bar, 64px high with 40px corners, 16px from the top. Logo at the start, pages in the middle, avatar at the end. The current page is green text.
- **Phone:** a dark pill at the bottom, 48px high, with a green pill sliding behind the current icon and the avatar in its own circle. It shrinks to 80% as you scroll down.

### Panel

The signature surface for a quick edit. It rises from the bottom on every screen size, at most 420px wide and 80% of the height, with 16px top corners, a grab handle and a round close button. Everything in a panel with Save is a draft until Save.

### Empty states and skeletons

An empty list is one row: a muted icon, a plain title ("No recipes yet") and at most one action. A skeleton has the page's own shape and draws only what every version of the page has.

### Motion

- Pages slide in 40px over 300ms (`cubic-bezier(0.2, 0, 0, 1)`), by direction. Only the arriving page moves, and the bars hold still.
- Controls ease in 100 to 250ms. The dish's hue fades in place and never slides.
- The landing uses one long ease (`cubic-bezier(0.16, 1, 0.3, 1)`) for its reveals.
- Reduced motion turns page motion and reveals off.

### Landing

Same tokens, bigger scale: 52px pill buttons, tiles with 32px corners tinted with the nutrition hues, and real app captures in dark phone frames.

## Do's and Don'ts

### Do:

- **Do** use the shared tokens. A new colour needs a job no existing token has.
- **Do** show "found", "picked" and "active" in Norish Green.
- **Do** keep pure white cards on the warm ground in light.
- **Do** give every button an icon and one short word.
- **Do** check light, dark, phone and desktop before calling a screen done.

### Don't:

- **Don't** fake glass on the web, with blur or see-through surfaces.
- **Don't** use the lime `success` as a brand highlight.
- **Don't** use a serif, paper textures, chalkboards or handwriting.
- **Don't** use cold greys or dense stat tiles.
- **Don't** use gradient text, on AI actions either.
- **Don't** use streaks, badges, confetti, glowing cards or decorative gradients.
- **Don't** morph a photo from card to page, or animate a list being reordered by a filter or sort.
- **Don't** put a warning colour on plain information.
