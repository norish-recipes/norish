---
name: Norish for iPhone
description: The Kitchen Table on iPhone, with the system's own glass for chrome and solid cards for content.
colors:
  accent: "oklch(46.37% 0.0828 150.36)"
  accent-foreground: "oklch(99.11% 0 0)"
  accent-text: "oklch(30% 0.085 150.36)"
  accent-text-dark: "oklch(88% 0.11 150)"
  muted: "oklch(30% 0.012 80)"
  muted-dark: "oklch(89% 0.011 80)"
  background: "oklch(96.4% 0.016 88)"
  surface: "oklch(100% 0.0008 150.36)"
  foreground: "oklch(21.03% 0.0015 150.36)"
  sand: "rgb(241 237 228)"
  sand-dark: "rgb(45 43 38)"
  stroke: "oklch(45% 0.03 85 / 0.16)"
  stroke-dark: "oklch(100% 0 0 / 0.14)"
  thumb: "oklch(100% 0.0008 150.36)"
  thumb-dark: "oklch(43% 0.008 80)"
  plan: "oklch(58.82% 0.1533 253.28)"
  shop: "oklch(86% 0.15 92)"
  shop-foreground: "oklch(25% 0.03 85)"
typography:
  large-title:
    fontFamily: "Inter_600SemiBold"
    fontSize: "34px"
    fontWeight: 600
  recipe-title:
    fontFamily: "Inter_600SemiBold"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: "38px"
    letterSpacing: "-0.7px"
  cook-step:
    fontFamily: "Inter_500Medium"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: "44px"
    letterSpacing: "-0.3px"
  section:
    fontFamily: "Inter_600SemiBold"
    fontSize: "24px"
    fontWeight: 600
  prominent:
    fontFamily: "Inter_600SemiBold"
    fontSize: "17px"
    fontWeight: 600
  body:
    fontFamily: "Inter_400Regular"
    fontSize: "16px"
    fontWeight: 400
  control:
    fontFamily: "Inter_500Medium"
    fontSize: "15px"
    fontWeight: 500
  detail:
    fontFamily: "Inter_400Regular"
    fontSize: "14px"
    fontWeight: 400
  label:
    fontFamily: "Inter_600SemiBold"
    fontSize: "13px"
    fontWeight: 600
rounded:
  list-card: "20px"
  sheet-card: "22px"
  page-card: "24px"
  full: "9999px"
components:
  pill-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
    rounded: "{rounded.full}"
    padding: "0 15px"
    height: "36px"
  pill-default:
    backgroundColor: "{colors.thumb}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    padding: "0 14px"
    height: "34px"
  toggle-chip:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    padding: "0 14px"
    height: "36px"
  sheet-field:
    backgroundColor: "{colors.sand}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "48px"
  sheet-card:
    backgroundColor: "{colors.sand}"
    rounded: "{rounded.sheet-card}"
  card-row:
    typography: "{typography.body}"
    padding: "0 16px"
    height: "52px"
  segmented:
    backgroundColor: "{colors.sand}"
    rounded: "{rounded.full}"
    padding: "4px"
    height: "44px"
---

# Design System: Norish for iPhone

Read the root [DESIGN.md](../../DESIGN.md) first. Its North Star, colour jobs, shapes and don'ts hold here. This file lists what differs on iPhone. The code wins where it differs: tokens in [global.css](src/global.css), the kit in [components](src/components).

## Overview

**Creative North Star: "The Kitchen Table"**

The same table, in iOS's own materials. Content sits on solid cards. Controls that float above it are real Liquid Glass, drawn by the system. Someone who knows iPhone should never have to learn a control here.

**Key Characteristics:**

- Native headers, tab bar, sheets, menus and alerts.
- Glass for chrome, solid cards for content.
- One spring, light haptics, and no motion the reader turned off.

## Colors

The root palette, with these differences.

### Primary

- **Norish Green, as text** (`accent-text`): darker in light and paler in dark than on the web, so it stays readable on a glass sheet over any page.

### Secondary

- **Calendar Blue** (`plan`): the Plan swipe on a recipe.
- **Shop Yellow** (`shop`): the Groceries swipe, and pausing something in Settings.

### Neutral

- **Warm Grey** (`muted`): close to Ink here, for the same reason as the green text.
- **Sand** (`sand`): grouped cards, fields and switches on a sheet. Off a sheet, cards are white.
- **Hairline** (`stroke`): the 0.5pt edge around sand.
- **Thumb** (`thumb`): the solid white of small buttons and the picked segment.

### Named Rules

**The Sand Rule.** On a sheet, group content on sand. On a page, group it on white. `useOnSheet` tells a component which one it is on.

## Typography

**Display and Body Font:** Inter, one static face per weight.

### Hierarchy

- **Large title** (600, 34px): a tab's name. It fades as the list scrolls.
- **Recipe title** (600, 32px, 38px line, -0.7px), centred under the photo.
- **Cooking step** (500, 28px, 44px line): read from across the counter.
- **Section** (600, 24px): "Today", "Your library".
- **Prominent** (600, 17px): sign-in buttons and fields, cook mode controls and the recipe editor. Text you type or read there is 400.
- **Body** (400, 16px): rows. Names in a list are 600.
- **Control** (500, 15px; 600 when picked): pills, chips and segments.
- **Detail** (400, 14px): the line under a name.
- **Label** (600, 13px, Warm Grey): the heading over a card.

Text grows with the reader's text size. Pills stop at twice their size.

## Layout

- Pages have 20px at the sides, sheets 16px.
- Related controls sit 12px apart, and a list starts 16px under them.
- Rows are at least 52px high, 60px with a picture.
- The tab bar and its accessory float over the list, which fades out beneath them.
- An unfolded iPhone Duo shows two columns, with the bar at the side.

## Elevation & Depth

Depth comes from the system: glass above, content below. Cards have no shadow. Small solid buttons and the picked segment carry a very light one, and a row picked up to drag carries a larger one.

### Named Rules

**The Real Glass Rule.** Glass comes only from native components, and only for controls that float over content or sit in chrome: header buttons, the tab bar, its accessory, floating buttons. A control inside a card, row or field is solid.

**The Clear Sheet Rule.** A sheet is glass from edge to edge. Nothing on it paints a strip or a footer of its own.

## Shapes

- **Full pill:** buttons, chips, fields, switches.
- **24px:** cards on a page. **22px:** cards on a sheet and in Settings. **20px:** recipe cards in a list.

## Components

Check [components](src/components) first. Native controls come from `@expo/ui` and the navigation stack, the rest from HeroUI Native and the kit.

### Buttons

- **Body pill:** white with a light shadow, 34px high. Green with white text for the main action, 36px high.
- **Icon button:** a solid 40px circle, 28px on a photo, 48px beside a field.
- **Glass button:** a round glass button with one SF Symbol, for chrome only.
- **States:** a press springs to 0.96, disabled dims to 40 or 50%.

### Page action

Each tab has one main action, in the glass bar above the tab bar: Add recipe, Add items, Plan recipe, Cook. No second plus button in the header.

### Sheets

- The native header holds everything: Close on the left, the title, and the confirm on the right, always a word such as Save. The confirm stays visible and greyed out until there is something to do.
- A sheet that scrolls opens at 62% and drags to full height. A sheet that fits is as tall as its content.
- No buttons pinned to the bottom.

### Fields

A 48px sand capsule with a hairline and no focus ring. A button sits beside the field at the same height, never inside it.

### Segmented control

A 44px sand track, or 34px compact, with a white thumb that slides to the pick.

### Cards and rows

Rows share one card with a hairline between them, starting at the label. A row that opens something ends in a chevron.

### Drag, swipe and haptics

A long press lifts a row, which tilts and casts a shadow. Swiping a recipe shows its actions in their own colours. A light haptic marks a change, and a success or error one marks a result.

### Motion

One critically damped spring (damping 30, stiffness 260) moves everything, so nothing bounces past its end. Under Reduce Motion, things fade or simply change.

## Do's and Don'ts

### Do:

- **Do** use the system's control before building one.
- **Do** use `useGroupedFill`, `Card` and `CardRow` for grouped content.
- **Do** confirm a copy in place, with the icon turning into a check.
- **Do** check Reduce Motion, Reduce Transparency, large text, dark mode and right-to-left.

### Don't:

- **Don't** draw glass by hand, or put it inside a card.
- **Don't** give a sheet a solid footer.
- **Don't** put a button inside a field.
- **Don't** add an Add button to an empty list when the page already has one.
- **Don't** replace a native gesture, such as swiping back.
