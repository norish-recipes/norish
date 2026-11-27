# 02: Household Names

**What to build:** Random default names, the upgrade rename, an admin-only rename on web and mobile, and the mobile household row showing the name only. See the spec, "Household Names".

**Blocked by:** none

**Status:** done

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

### Review round 1 (2026-11-27, range 232e34ea9..f4a3c7032)

Standards:

- S1 fix: the draft/`canSave` rule is written twice (web card, mobile screen); move it into `shared-react`.
- S2 fix: the rename write (`name`, `updatedAt`, `version + 1`) appears three times in the households repository; one helper.
- S3 verify: the rename's tRPC error messages state a reason; shorten only if they reach the user.
- S4 verify: web Save sits below the field; follow whatever the other one-field settings cards do.
- S5 fix: `moveToHouseholdOfOne` takes five positional parameters and a bare `undefined`; pass the optional ones as an object and make the name required.
- S6 reject: `newHouseholdName` is the name a new household gets, claim rule included; the name is honest.
- S7 reject: `claimsNameHouseholds()` is already the one named predicate; its call sites gate different actions.
- S8 fix: the subscription's `claimsNameHouseholds ?? true` default is load-bearing and unexplained.
- S9 fix: `renameHousehold`'s optional `version` and `nameRow(name)`'s parameter are never varied; drop the generality.

Spec:

- P1 fix: households made outside Better Auth's hook (the repository's `createUser`, the repository default name) still get "My household".
- P2 verify: raising `UPGRADES_VERSION` reruns the older passes; the new pass should not depend on them rerunning.
- P3 verify, else reject: the upgrade's per-row write must carry the name predicate so a second run is harmless. Scale is rejected: an instance has few households and each needs its own random name.
- P4 fix (bug): the `renamed` realtime handler applies any payload; guard on household id and version.
- P5 fix: the mobile rename sheet keeps Save enabled after the reader stops being admin.
- P6 fix (docs, ticket 11): the 0.28.0-beta release notes still say the household name field allows 100 characters; verify no 100 limit is left in code.

Fix round 1 (4d715237d..31bf305f0): S1, S2, S3 (the messages did reach mobile toasts), S5, S8, S9, P1 (the unused `createUser` was deleted), P2 (the runner now runs only passes newer than the instance), P4, P5 fixed. S4, P3 and P6's code half were checked and needed no change. Re-review of the range by a second model found no defects; its one optional note (a rename that commits while the connection drops shows the refusal toast before the new name arrives) is rejected as the old generic error's behaviour. Gates green at 31bf305f0. Not yet seen on a device: the mobile rename gets a simulator pass with ticket 03's screens.
