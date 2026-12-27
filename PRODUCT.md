# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: the everyday household member.** They cook from Norish, shop with it and plan the week with the people they live with. They may not be technical, and someone else may have picked and installed the server. When needs clash, they win.

**Secondary: the administrator.** Usually the household's self-hoster. They install Norish, update it and set up sign-in, imports and AI. Admin settings and the docs are for them.

**Also:** someone without an account who opens a Share Link to a recipe, cookbook or planned meal.

## Product Purpose

Norish is a self-hostable app for a household's recipes, meal plan, groceries and pantry. It succeeds when the whole household uses it to cook, shop and plan, not only the person who installed it.

## Positioning

Self-hosted without the compromise: free, open source (AGPL-3.0) and on your own server, but as polished as a commercial app, with a native iPhone app, offline use and changes that reach everyone in the household live.

## Operating Context

- **In the kitchen:** cooking step by step with timers, while the screen stays on.
- **In the shop:** ticking off a shared list by store and aisle, sometimes without a connection.
- **At home:** collecting recipes, planning the week, and keeping the pantry up to date by typing, barcode, voice or photo.
- **Devices:** phones and desktops, in the browser or as an installed web app, and the iPhone app. A tablet counts as a desktop.
- **Server:** a household runs its own instance, or shares one with other households. Everything a household keeps stays inside it unless it or the administrator shares it.

## Capabilities and Constraints

- **Imports:** recipe sites, YouTube, Instagram, TikTok, photos, PDFs, pasted text, and archives from other recipe apps.
- **AI is optional.** An administrator sets it up. Imports from video, photos, PDFs and plain text need it, and so do some websites. Screens must work without it.
- **Offline:** recent recipes, cookbooks, groceries, stores and the calendar around today stay available. Changes queue and sync later, so queued, failed and conflicting changes are real states to design for.
- **Languages:** the locales in `packages/i18n/src/locales.ts`, Arabic (right to left) included. Text length varies a lot.
- **Themes:** light and dark.
- **Terminology:** `CONTEXT.md` is the glossary. Use its terms and avoid the words it lists under _Avoid_.
- **Android:** a later goal. There is no Android app today; Android users have the web app.

## Brand Commitments

- **Name:** Norish, after the maintainer's dog Nora plus "dish". It also sounds like "nourish".
- **Logo and icons:** `apps/web/public/brand`, `apps/landing/public/brand` and `apps/mobile/assets/brand`.
- **Voice:** plain and short. Sentence case, no em-dashes, no cute lines ("No recipes yet", not "Your library awaits").
- **Honest pictures:** visuals never suggest behaviour the product doesn't have.
- **Binding decisions:** the web does not fake glass ([ADR-0020](docs/adr/ui/0020-norish-does-not-fake-glass.md)), and recipe pages take their hue from the dish ([ADR-0023](docs/adr/ui/0023-recipe-pages-take-their-hue-from-the-dish.md)).

## Evidence on Hand

- Real app captures, light and dark, and photos of Nora: `apps/landing/assets/screenshots`.
- Docs screenshots: `apps/docs/static/img/screenshots`.
- Release notes: `apps/docs/docs/release-notes`.
- No testimonials, user numbers, press or benchmarks are recorded here. Do not invent any.

## Product Principles

1. **One pattern per thing.** The same action looks and works the same on every screen. Reuse the app's own components before making new ones.
2. **Hide the machinery.** Ask for one plain thing in the user's own words. What Norish guessed or left out is reachable, not always on screen.
3. **Only show what you can act on.** No read-only rows with an explanation, and no notes that aren't needed to act.

## Accessibility & Inclusion

- **Undecided:** which standard to meet (WCAG 2.2 AA was proposed, not chosen).
- **Already required by specs:** Reduce Motion, Reduce Transparency on iPhone, large text and right-to-left layouts.
- Allergy warnings are drawn for the signed-in reader's household and stay in the recipe header.
