# 08: Household Shares

**What to build:** The Household Share itself: create, invite, accept, change, extend and end, with the household screen's lists on web and mobile. What is shared becomes visible in tickets 09 and 10. See the spec, "Household Shares", and ADR-0045.

**Blocked by:** 01

**Status:** done

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [x] **Schema:** the sharing household, the receiving household, recipes and/or meal plan, the expiry policy and when it expires, the invite token's hash and when it expires, accepted and ended. A pair of households has at most one live share in each direction.
- [x] **Invite:** the sharing household's admin creates the share and gets a link. The token is long and random, stored hashed, works once and is valid for 24 hours. Only the receiving household's admin can accept; a household can't accept its own invite. The expiry is counted from acceptance.
- [x] **Under the Everyone policy** only the meal plan can be chosen.
- [x] **Change and end:** the sharing household's admin changes what is shared, extends an expired share without a new acceptance, or ends it. The receiving household's admin can end it. Ended shares leave both lists.
- [x] **Membership:** a household merged into another loses the shares it gave and received.
- [x] **Realtime:** both households' channels hear every change.
- [x] **Web and mobile:** "Shared with" and "Shared with us" on the household screen. Members see them; only admins act.
- [x] **Tests:** accept by a member refused, accept twice refused, invite expiry, extend after expiry, merge drops shares.
- [x] **E2E:** one household invites, another's admin accepts, both see the share, either ends it.

## Comments

- Schema: one `household_shares` table (0099). An invite is a row with no receiving household; its token is 256 random bits kept as an unkeyed SHA-256 (no master-key re-key needed), shown once, and "New invite link" replaces it. A partial unique index on (sharing, receiving) where `ended_at IS NULL` keeps one share per direction; accepting ends an expired one from the same household in the same transaction rather than refusing. Ended rows stay (ended_at set); merges and erasure delete the household's rows and announce the other side.
- "Live" is `liveHouseholdShare()` in `packages/db/src/repositories/household-shares.ts` and `householdShareStatus()` in `packages/shared/src/lib/household-shares.ts`. Tickets 09 and 10: `getHouseholdsSharingWith(householdId, "recipes" | "mealPlan")`, one read on `idx_household_shares_receiving`; listen to the households channel's `shareChanged` (already invalidates `householdShares.list`).
- Decided: Extend also saves what is shared (the expired sheet shows the switches); an unaccepted invite whose link expired drops out of "Shared with"; refusal "already" names no household. The expiry rule moved to `packages/shared/src/lib/expiry-policies.ts`; the share vocabulary (what, durations, until, expired) lives under `common.household.shares` so it ships outside settings for ticket 09.
- Mobile entry point: the accept sheet is the root route `/invite/[token]` (`norish://invite/<token>`), matching the web path `/invite/<token>`; nothing opens it from a server link yet (pending decision). Mobile was typechecked only, not seen on a device. All share writes are uncaptured (`householdShares` router), so offline they fail at once; the invite read is never persisted.
- The E2E stack runs the Everyone policy, so the spec shares only the meal plan; recipe sharing under the Household policy is covered by unit and repository tests.

### Review round 1 (2026-11-28, range d189a29b1..9e70bae99)

Standards:

- S1 fix: "live" is written three times on the server and again for the clients; one in-memory rule and one query filter.
- S2 fix: the status tag, the "only the admin can accept" test and `useShareText` are each written for web and for mobile; once in shared-react. The `WORDS`/`SHARES` key prefixes are repeated and then hard-coded again.
- S3 fix: comments over two lines (`household-locks.ts`, `household-shares.ts`).
- S4 fix: three input schemas repeat `recipes`, `mealPlan`; the expiry policy is a union, a list and a switch.
- S5 fix: the web panel repeats one body and footer layout for create, manage, extend and the invite.
- S6 reject: the mobile effect that closes a sheet whose share is gone is a navigation effect, not state copied from props.
- S7 reject: matching a refusal by its message is how join refusals already work (`joinRefusalOf`).
- S8 reject: the lock extraction in `households.ts` was its own commit.

Spec:

- P1 reject: the invite page's own URL carries the token through any proxy log; it works once and for 24 hours.
- P2 reject: the service worker cache holding the invite page is on the device that was given the link.
- P3 reject: telling "used" or "expired" from "gone" needs the 128-bit token; the canvas asks for those messages.
- P4 fix (bug): after a policy switch, changing or extending an existing recipes share fails, and an invite made before the switch is accepted with recipes. Rule: under the Everyone policy the server never changes a share's recipes setting (a new share stores it off; change, extend and accept keep what is stored).
- P5 fix (bug): a household joining through sign-in claims drops its shares without telling the other households.
- P6 fix (bug): on mobile a renewed invite link is lost when the sheet remounts.
- P7 fix: a pending invite's terms can be changed after the other admin saw them; change is refused until accepted.
- P8 fix: the web household page shows empty lists while the shares load; seed them on the server.

UI pass 3 (simulator and browser):

- U1 fix: iOS does not return to an invite after signing in.
- U2 fix: a new invite reads "25 h left".
- U3 verify, fix: the members table clips its actions at phone width.
- U4 fix: End share on iOS is an unlabelled icon.
- U5 verify: the web invite link row showed no share button (headless Chromium cannot share).
- U6 fix: web empty lists are an inline row, not `EmptyState`.
- U7 fix: after accepting, iOS lands on Recipes; web lands on the household page.
- U8 reject: two pending invites are two invites, each for a household not yet known.
- U9 fix: "Snug Bowl want to share" (grammar). The wrapped "For" value at phone width: rejected.
- Not seen running: the expired state and Extend; covered by tests in the fix round.

Fix round 1 (908cf5c25..d8f4dec37): S1-S5, P4-P8, U1-U4, U7, U9 fixed, plus tests for the expired state and a member's view. U5 holds as built (the link row shows share wherever the browser can share). U6 rejected after a second look: the share cards already use the inline `EmptyState` every settings card uses; the page card is for whole pages. The members table clipped at phone width before this ticket too; fixed. Mobile lists no longer show an empty state before the first read (d8f4dec37). Gates green; E2E `household-shares`, `settings-household`, `leaving-and-joining`, `first-paint` 41/41. The mobile return-to-invite and landing fixes are unit-tested, not yet seen on a device.

### Re-review of fix round 1

- R1 fix: an invite held across sign-in is never dropped when sign-in is cancelled or the reader signs out, and is held even when a session exists at cold start.
- R2 fix: one failed share announcement on a join stops the rest; catch each on its own.
- R3 fix: a change or extend that would leave a share opening nothing answers "stale", not the declared "empty".

This is the last fix round inside this ticket; anything further goes to the whole-branch review.

Fix round 2 (a9a89cd6e, a4163a69a, 810e4bc7a): R1-R3 fixed. A held invite lives only while the sign-in screen it was opened for is showing. Gates green; E2E `household-shares` and `leaving-and-joining` pass. Open for Mike: how an invite link opens the app from a server URL (same question as Share Links).
