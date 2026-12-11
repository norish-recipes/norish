# iPhone Duo

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-10. Target Version: 0.29.0, built after `.scratch/recipe-page-tabs/`. The mobile app version is not bumped, so TestFlight builds go out under 0.29.0. The design is the canvas https://claude.ai/artifact/YHrqpwG1kqngBgiCPGVe8y: page "Duo designs" for the app, "Web sign-in" for the web wall, and "How it was checked" for the native evidence. The boards are deliberate, so build what they draw. Where a sticky and a board disagree, the board wins. They are not pixel perfect: the app's own components and tokens win, and existing screens keep their components at their real sizes. The tickets are in `issues/`.

## Problem Statement

On the iPhone Duo, Norish draws a phone layout across a screen twice as wide, and both closed and unfolded it runs under the system side bar. Ingredient amounts are hidden, and cook mode's close button sits under the clock (tapping it opened Control Center). The side bar is the right 84 pt, holding the camera, clock, Wi-Fi, bar buttons and search. A long step shows only a few lines in closed cook mode. The page action sits in a full-width bottom accessory, which the Duo's side bar does not minimise.

## Solution

**The device.**

- **Closed:** 466 × 678 pt.
- **Unfolded landscape:** 951 × 669 pt.
- Both have the side bar in the right 84 pt.
- **Unfolded upright** (669 × 951) is the normal iPhone layout and does not change.

Layout follows the window, not the device model. Content always stays clear of the side bar, and layouts react live to folding and unfolding.

**Chrome, on every screen:**

- The page action (Cook, Add recipe, Add items, Plan recipe) is the system's glass button bottom right, beside Search, in place of the bottom accessory.
- Icon actions go into the side bar: Back, Favourite, More, Filters on Recipes, the Stores gear on Groceries, Add tag on Content, and Close in cook mode. The Stores gear opens today's list-settings menu.
- A running timer is the system badge on a clock button in the side bar. Outside cook mode it opens the `/timers` sheet. Inside cook mode it opens cook mode's glass timer list across the bottom. It replaces the accessory's timer capsule.

**Unfolded screens.** Each splits on the fold: left 20–455, right 495–867, with a 40 pt gutter on the fold.

- **Sign in:**
  - A wall of twelve CC0 photos in three columns on the left. Each column drifts slowly the other way from its neighbour, and the wall stands still with Reduce Motion on.
  - Today's form in a card on the right, with the logo above it.
  - Closed, sign-in is as today.
  - The web sign-in gets the same wall from 1024 px, with today's card on the right. Below that, web is unchanged. Sign up and the auth error page share the frame.
- **Recipes:**
  - The grid has 4 columns and the list 2.
  - "Your library", the All / Recipes / Cookbooks switch and the grid/list toggle share one row.
  - Today shows more of its existing row.
- **Search:**
  - Before typing: Categories spans the width, Recent sits on the left, and Quick filters and Tags on the right.
  - The field sits bottom right with its scope chips above it, never wider than the field.
  - While typing: the field floats above the keyboard with a glass Close beside it, as normal search has. Matching recipes are on the left and "Narrow to" on the right.
  - Results come in two columns under the sort and the count.
  - Filters stays beside the avatar.
- **Recipe:**
  - The photo and the facts (title, description, Glance Bar, tags) share the first row. The rating is the last card in Info, as on every iPhone (Mike, 2026-12-10, `.scratch/recipe-page-tabs/issues/07-phone-round.md`; the boards still draw it under the title).
  - Then Ingredients on the left, beside Steps / Info on the right.
  - On scroll, the photo row leaves and the Ingredients card stays in view, scrolling on its own when it is taller than the screen.
- **Cook mode:**
  - The left side shows the header and only the current step's ingredients, with the servings stepper and options.
  - The right side shows the step and the cook bar. The bar holds previous, keep-awake and Next step; there is no Ingredients button.
  - Closed, cook mode keeps today's Steps ↔ Ingredients toggle and the step's one ingredient line, and a long step shows in full.
- **Groceries:**
  - Each store is a card. The cards fill the two halves in order, each next card going under the shorter column.
  - The Groceries / Pantry switch sits top right.
- **Calendar:** day cards with today ringed and a + per day. Days run down the left half and then the right, in date order.
- **Settings:** two panes split on the fold, with today's list on the left and the picked page on the right. Back leaves Settings. Page actions ("Add token", "Create key") are the glass button. Sheets don't change.

~~**Half open.** When the Duo stands half open, cook mode puts the step in the top half, and the step's ingredients plus the cook bar (with the running timer in it) in the bottom half. Close sits in the content's top right, since there is no side bar in this position.~~

Dropped 2026-12-11 by the owner (no custom native module): half open shows the normal layouts, and the struck half-open lines are not built.

## User Stories

1. As a Duo owner, I want nothing hidden under the side bar.
2. As a cook on an unfolded Duo, I want the step and its ingredients side by side.
3. ~~As a cook with the Duo half open on the counter, I want the step on the upright half.~~
4. As a reader, I want the wide screen used: more recipes per row, and ingredients beside the steps.
5. As a cook, I want running timers visible from any screen.

## Implementation Decisions

- **Window metrics** are read live. `lib/home-indicator.ts`, `lib/use-tab-scroll.ts` and `components/sheet.tsx` freeze them at launch today, and they must follow folding.
- **Side-bar clearance:**
  - If iOS reports the side bar as a safe-area inset, use it.
  - Otherwise, use a measured inset keyed on window size.
  - Ticket 01 settles which on the simulator.
- **Fold layout** is a plain-JS check: wide landscape windows split at width / 2. Nothing reads the hinge area.
- **Rotation:** `app.json` is portrait-only. The simulator already runs the app unfolded at 951 × 669. Ticket 01 checks whether any orientation needs adding.
- **Bar items:**
  - A bottom-bar item drawn as one custom label (no `buttonStyle`) stays bottom right as system glass. Icon items move into the side bar.
  - Both were verified in a throwaway SwiftUI app (canvas "How it was checked"), not yet in Norish. Expo Router `Stack.Toolbar` (with `Badge`) is the first thing to try; a native item is the fallback.
  - Normal iPhones keep today's accessory.
- ~~**Half open** needs a small native module over `UIHingeInteraction` / `onHingeChange` (posture and angle). It lives beside the other modules in `apps/mobile/modules/` and is built from the hinge demo.~~
- **Sign-in photos:**
  - The twelve StockSnap CC0 photos are listed in `.scratch/ios-duo/sign-in-photos.md`. They ship inside both apps.
  - Each StockSnap page must be opened once by hand to confirm the licence before release. The site blocks automated reads.
  - The wall uses Reanimated plus `useReducedMotion` on native, and CSS with `prefers-reduced-motion` on web. No new dependency.

## Testing Decisions

1. **Unit:** the fold split and side-bar inset helpers, and the shorter-column placement for store cards.
2. **iPhone Duo simulator** (`agent-device fold open|closed`): one Maestro flow per screen ticket, run closed and unfolded. Each flow checks that the side-bar items, the glass action and the badge are reachable.
3. **Normal iPhone:** the existing Maestro flows still pass, which shows the accessory and layouts are unchanged.
4. **Web:** an E2E checks that sign-in from 1024 px shows the wall and still signs in.

## Out of Scope

- iPad. `supportsTablet` stays false, and a later small spec can turn it on.
- The server sheet (canvas page "Server sheet · all iPhones"), which is its own later spec.
- Android foldables.
- Unfolded upright layouts beyond the normal iPhone layout.

## Further Notes

- The canvas's cook note says the whole list sits "behind the Ingredients button in the cook bar". The unfolded and half-open boards draw no such button, and the boards are what to build.
- Seen once on the Duo and not reproduced: unfolding with the app open stretched the Search button. Ticket 01 watches for it.
