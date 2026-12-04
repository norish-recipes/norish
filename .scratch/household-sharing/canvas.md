# Household sharing: canvas decisions

Canvas: https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc (pages "Household & invites", "Library & calendar", "Share links"). Settled with Mike on 2026-11-27 over four rounds. Where this file and the spec disagree on wording or presentation, this file wins.

The boards are not pixel perfect. Build every screen from the app's own components, sizes and tokens; the canvas only decides what goes where.

## Everywhere

- **Wording:** "Save", "Save cookbook", "Add to plan", "Open copy", "Open plan". Never "my" or "your" (so not the spec's "Save to my recipes", "Open your copy", "Add to my plan").
- **Household mark:** the users icon on a warm clay tint, never glass. A shared thing is labelled with the sharing household's name.
- **Link row:** one design for every link (Share Link, share invite, join invite).
  - Mobile: the read-only field with a link icon, then copy and share as two icon buttons side by side in the field colour (`CopyField`). No "Share" pill.
  - Web: one rounded read-only field with a link icon and quiet icon buttons inside it: copy and share, plus open on Share Links.
  - Never a coloured "Latest link" box.
- **Expiry choice:** mobile shows it as a card row with a chevron menu; web keeps the Select beside "Create link" as in `recipe-share-panel`.
- **Empty lists:** web uses the `EmptyState` page card (icon and title); mobile uses `EmptyCard`. No subtitle, no Add button in the empty state.
- No hint telling the user to send the link to the other household's admin.

## Household screen (ticket 08)

- Two lists: "Shared with" and "Shared with us". Members see both; only admins get actions.
- Web: the household page is two columns: household, members and join code on the left; "Shared with" and "Shared with us" on the right.
- Mobile: the lists sit on the household screen; sheets cover create (what, how long), the invite link, manage (change what is shared, end), the expired state, a received share, the row menu, and the end confirmation.
- "Extend" shows only on an expired share.
- Accept sheet: shows who shares what and for how long. Closing it declines. A member opening an invite sees that only the admin can accept; a refused invite (own household, already shared, expired) says so.

## Library and recipe page (tickets 06, 09)

- **Marked in place:** a shared recipe or cookbook shows in the normal Library and search with a clay-tinted chip carrying the sharing household's name in the heart's slot (a shared recipe can't be favourited).
- **"From" filter:** the filters sheet (mobile) and panel (web) get a "From" row with one chip for the reader's household and one per sharing household. It shows only while a share exists.
- **Shared recipe page, mobile:** "Save" / "Open copy" are icon-only glass buttons beside the ⋯ button, where the heart goes. No floating buttons on native.
- **Shared recipe page, web:** floating pills. Desktop: bottom-right. Phone width in the app: "Save" bottom-left, "Cook" bottom-right, above the nav.

## Share Link pages (tickets 04, 05, 06, 07)

- The pages are the standard recipe and cookbook pages, read-only: no logo, no top bar. The language picker sits inline (in the summary card or title row).
- The one action ("Save", "Save cookbook", "Add to plan", or "Open copy" / "Open plan" once saved) is a single pill bottom-left on public share pages. A signed-out reader and the sharing household get no button.
- Cookbook pages get a banner cover: on mobile the cover fades into the page with the title centred; on web the banner is new with this work.
- Planned recipe page: the recipe headed by its day and slot.
- Making a link from a cookbook or a planned recipe follows the recipe share screen/panel with the link row above.
- **Settings inventory:** renamed from "Recipe share links" to "Share links"; each row says its kind. Web shows it as a table card.

## Calendar (ticket 10)

- **Plan switch**, not a permanent overlay: the reader's own plan, the sharing household's plan (view only), or "Both plans", which layers the other household's entries into the reader's days with a chip and a ring.
- Mobile: the switch is a glass icon button beside the avatar, top right. The calendar has no title and no manual sync. No "View only" chip.
- Web: the plan toggle only; no CalDAV button there.
- An entry the reader added from a shared one shows once, with a solid accent chip "You and the Smiths" (the household's name).
