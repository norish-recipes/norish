# 02: Household Names

**What to build:** Random default names, the upgrade rename, an admin-only rename on web and mobile, and the mobile household row showing the name only. See the spec, "Household Names".

**Blocked by:** none

**Status:** ready-for-agent

- [x] **Word lists:** about 50 English adjectives and 50 kitchen nouns in `packages/shared`, and a picker that returns "Adjective Noun". `insertHouseholdOfOne` and every other place that uses `NEW_HOUSEHOLD_NAME` names new households this way, except on claim instances.
- [x] **Migration:** households named exactly "My household" get a random name. It is skipped on claim instances. The migration runs through the query builder, with no raw SQL.
- [x] **Rename:** a tRPC mutation that only the household admin can call. It trims the name, refuses an empty one, allows at most 50 characters, and is refused when OIDC claim mapping is enabled. Realtime updates every member's household read.
- [x] **Web:** the household info card edits the name for the admin; others see it read-only. Hidden on claim instances.
- [x] **Mobile:** the household screen's name row shows the name only and opens a rename for the admin. The role moves to the members list.
- [x] **Tests:** the picker's shape; the rename's refusals (member, claim instance, empty, too long); the migration leaves renamed households alone; `parseOIDCClaims` still ignores the default name.

## Comments

- Sign-up households come from the 0088 SQL trigger, so the trigger keeps "My household" and Better Auth's `user.create.after` hook renames it at random. On a claim instance it stays the default.
- I wrote the "migration" as a boot upgrade (`startup/upgrades/before-0-28-household-names.ts`, `UPGRADES_VERSION` 2) so it could use the query builder. An instance that is a claim instance when it upgrades never renames its households, even if claims are switched off later.
- `households.get` now returns `claimsNameHouseholds`, and `useHousehold` exposes it as `canRename`. Renames are versioned: a stale rename is refused with CONFLICT and the reader re-reads. A new `renamed` realtime event updates every member's view.
- Mobile renames in a new `settings/household-name` fit sheet. The members list already showed each member's role, so nothing else had to move.
