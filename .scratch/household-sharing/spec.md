# Household sharing

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-11-27.

- **Vocabulary:** CONTEXT.md's **Household Name**, **Join Code**, **Share Link** and **Household Share** (Households & Permissions).
- **Decisions:** ADR-0045 (`docs/adr/households/0045-households-open-themselves-by-mutual-consent.md`) amends ADR-0041.
- **Target Version:** 0.28.0-beta.
- **Tickets:** in `issues/`. Mobile is in scope throughout. Tickets 02 and 03 wait for nothing. Every UI ticket for new sharing screens waits for the canvas (ticket 01), which runs in its own session.

## Problem Statement

Households on one server can't share with each other on purpose. Under the Household policy, grandparents can't follow their children's recipes or meal plan, and the only way to pass a recipe on is a read-only Share Link the other side can't save. Cookbooks can't be shared at all. Every household is called "My household" and can't be renamed. A join code can be guessed, because it lasts ten minutes and wrong guesses are unlimited.

## Solution

- **Household Names:** new households get a random kitchen name ("Copper Kettle"), and the household admin can rename theirs.
- **Join Codes:** a code lasts one minute and works once, and wrong guesses are limited.
- **Share Links:** they now cover a recipe, a cookbook or a planned recipe. A reader signed in from another household can save their own copy, or put a planned recipe on their own plan.
- **Household Shares:** one household lets another see its recipes, its meal plan, or both, live and read-only, for a set time.

## Decisions

### Household Names

- **Random default:** an English adjective and a kitchen noun from our own two lists of about 50 words each, kept in `packages/shared`. Names don't need to be unique.
- **Upgrade:** a migration gives every household still named exactly "My household" a random name. It doesn't run on claim instances.
- **Rename:** only the household admin can rename the household, on web and mobile. A name is trimmed, can't be empty, and is limited to 50 characters (_assumption_).
- **Claim instances:** when OIDC claim mapping is enabled (`OIDCClaimConfigSchema.enabled`), nobody can rename, and the rename control isn't shown. New households there keep "My household". _Assumption, not asked:_ claims find a household by its name, and `parseOIDCClaims` ignores the default name, so a random name could match a claim group by accident.
- **Mobile household screen:** the name row shows the name only. "Your household (just you)", Admin and Member move off that row. A member's role still shows in the members list.

### Join Codes

- A code lasts **1 minute** (`JOIN_CODE_LIFETIME_MS`, down from 10 minutes) and **works once**: a successful join clears it. It stays 6 digits.
- An account gets **5 wrong codes per 15 minutes**. After that the join is refused with "try again later" until the window ends.
- The counter uses the same Valkey fixed-window counter as `packages/auth/src/api-key-rate-limit.ts`. This closes the join-code item in `.scratch/launch-roadmap/map.md` milestone 3.

### Share Links

- **Targets:** a Share Link names exactly one recipe, cookbook or planned recipe. There is one Share Link table and one inventory: `recipe_shares` is generalised, not copied. The expiry policies and the active, expired and revoked states stay as they are. _Assumption:_ one table rather than three.
- **Who can make one:** whoever can edit the thing it names, as for recipes today. A planned recipe's link can be made by any member of the household whose plan it is on (_assumption_).
- **Cookbook link page:** title, cover and the cookbook's recipes _as they are when the link is opened_. Each recipe opens in the same read-only view a recipe Share Link gives.
- **Planned recipe link page:** the recipe with the day and slot it is planned for. Notes on the plan aren't shareable (_assumption_).
- **Management:** Share Link settings on web and mobile list all three kinds.

### Saving from a Share Link

- **Save to my recipes:** shown on a recipe or cookbook Share Link to a reader signed in from another household. It writes the reader's own copy along the Norish Recipe Archive path (`packages/shared-server/src/archive/norish-export.ts`, `norish-writer.ts`). Tags, categories and foods then map into the reader's household. Saving a cookbook copies the cookbook and its recipes.
- **No duplicates:** before writing, the household is checked:
  - A recipe the household already has by URL, found the way imports find it (`findExistingRecipe`), is reused.
  - A recipe without a URL remembers the Share Link it was saved from, and is reused when the same link is saved again.
  - Either way the button becomes "Open your copy".
  - The database's unique URL rule stays per Owner.
- **Add to my plan:** shown on a planned recipe's Share Link. It plans the recipe on the same day and slot in the reader's plan.
  - Under the Everyone policy it plans the original recipe.
  - Otherwise it saves a copy first, as above.
  - The new planned item remembers which planned item it came from.
- **A copy never follows the original.**

### Household Shares

- **Shape:** the sharing household, the receiving household, what is shared (recipes, meal plan, or both, changeable later), and an expiry: 1 day, 1 week, 1 month, 1 year or forever, counted from acceptance.
- **Under the Everyone policy** only the meal plan can be shared.
- **Invite:**
  - The sharing household's admin creates the share and gets an invite link.
  - The invite is a long random token, works once and is valid for 24 hours.
  - The receiving household's admin accepts it. A household can't accept its own invite or a second share from the same household.
- **Ending:**
  - The sharing household's admin can change what is shared, extend an expired share without a new acceptance, or end the share.
  - The receiving household's admin can end it too.
  - Either side ending it ends it for both.
  - Members see both lists, "Shared with" and "Shared with us", but can't change anything.
- **Between households:** whoever is a member at the time is covered. A household merged into another, when a household of one joins, loses the shares it gave and received. A recipe whose Owner leaves goes with them, and so leaves the share.
- **Read-only:** the receiving household can only look. The policy's edit and delete reach never widens. Favouriting, rating, planning, filing in a cookbook and making a Share Link all need a saved copy. Saving works from the shared recipe's page exactly as from a Share Link.
- **No passing on:** a share carries only what the sharing household owns, never what is shared with it.
- **Recipes:** the sharing household's recipes and cookbooks show in the receiving household's Library and search. How they are marked is decided in the canvas.
- **Meal plan:** everything on the sharing household's plan, notes included, shows read-only in the receiving household's calendar. Its planned recipes open read-only even when recipes aren't shared.
  - When a receiving entry came from one of the shared entries ("Add to my plan"), the two show as one entry marked "you and the Smiths".
  - Whether the other plan is layered over the calendar or reached by switching to it is decided in the canvas.
- **Realtime:** shares appear, change and end live on both sides, through each household's channel. No notifications.

## Out of scope

- Sharing groceries or the pantry, in any form.
- A server setting to switch Household Shares off.
- Two-way links. Two households that want both directions make two shares.
- Sending a recipe straight to another household's inbox. A Share Link covers it.
- Translated word lists for random names.
- A grocery list link for people without an account. A meal plan feed beyond CalDAV.
