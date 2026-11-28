# 08: Household Shares

**What to build:** The Household Share itself: create, invite, accept, change, extend and end, with the household screen's lists on web and mobile. What is shared becomes visible in tickets 09 and 10. See the spec, "Household Shares", and ADR-0045.

**Blocked by:** 01

**Status:** ready-for-agent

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
