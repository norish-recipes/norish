# Site icons

Status: ready-for-agent

Asked for by Mike on 2026-12-13. Target Version: 0.29.0. The recipe page's Source row shows the site's own icon where it shows a globe today, as the recipe page canvas drew it (`.scratch/recipe-design/spec.md` left it out of scope). The tickets are in `issues/`.

## What it does

A recipe with a source address shows that site's icon in its Source row: on the web, the iPhone, the Duo and a shared link. A site with no icon Norish can read keeps the globe. Nobody sets anything up.

## Implementation Decisions

- **A Site Icon belongs to a site, not to a recipe.** The site is the address's host without `www.` (`urlHost`). Every recipe from that site shows the same icon, and it is fetched once.
- **The server fetches it, never the reader's device.** The server already asked that site for the recipe. It goes through the guarded fetch (`guardedFetch` with `getPageRenderersConfig()`, ADR-0019), as `downloadImage` does, with a size limit and a time limit.
- **Which icon:** read the site's home page and take the largest icon its `<link rel>` tags name (`icon`, `shortcut icon`, `apple-touch-icon`), then `/apple-touch-icon.png`, then `/favicon.ico`. This reads standard HTML, with no rule for any one site. An `.ico` counts when it holds a PNG; an SVG is drawn to pixels. Anything that will not decode is a miss.
- **Stored like an ingredient icon:** a small square WebP under the uploads folder, named by its content hash, served by a public, immutable route that the auth proxy lets through, so a shared link shows it signed out.
- **A miss is remembered** with the time it was tried, as store lookup does, and tried again no sooner than 30 days later. A found icon is not refreshed.
- **When it is fetched:** when a recipe with an address becomes usable, when a recipe's address is edited, and for the sites of recipes that already exist after an upgrade from any release, with no admin action. It runs in the background on the queue, one site at a time per host, and never holds up an import.
- **How a client learns it:** the recipe it reads, and the shared link's view, say where the site's icon is or that there is none. A client makes no request for an icon that does not exist. The field assembly both apps share (`creditValues` in `packages/shared-react`) hands each app the icon with the host.
- **How it is drawn:** in the globe disc's place, at its size and rounding, on white so a transparent icon reads in dark mode. While it loads or if it fails, the globe.
- **No setting.** It follows `allowPrivateAddresses` through the guarded fetch and needs no AI.

## User stories

1. As a reader, I want to recognise where a recipe came from at a glance.
2. As someone upgrading, I want the recipes I already have to get their icons without doing anything.
3. As a self-hoster, I want my readers' devices not to contact recipe sites just to draw an icon.

## Testing

- Unit: which icon is chosen from a page (sizes, relative addresses, a `<base>`, no tags at all), an `.ico` with and without a PNG, a miss remembered and retried only after its window, a refused private address.
- Repository tests for the table against the test database.
- Web E2E where the harness can serve a fixture site: a recipe from it shows the icon in the Source row, signed in and on a shared link; a site without one shows the globe.
- iPhone: a unit test of the row, and a look on the simulator in light and dark.

## Out of scope

- Icons anywhere but the Source row (recipe cards, the editor, the import list).
- Refreshing an icon that was found, and an admin page to see or clear icons.
- A setting to turn it off.
- A glossary entry in `CONTEXT.md` while another session's edits to that file are uncommitted.
