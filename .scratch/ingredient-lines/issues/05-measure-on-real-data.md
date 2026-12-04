# 05: Measure the upgrade on real data

**What to build:** run ticket 04's dry run on old real data and hand Mike the list before the release ships.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Run it on a clone of the real 0.24 set. That is the raw PostgreSQL 17 data directory at `~/Documents/norish_prod_copy/db`: copy it, never mount the original, start a throwaway `postgres:17` on the copy, and restore a dump of it.
- [ ] Also run it on an instance first started on v0.15.x and upgraded through v0.21, holding the two Chefkoch recipes from #768. Their white "EL", "TL" and "n. B." lines are among the planned changes.
- [ ] Every planned change is listed as "before → after", with the food each re-pointed line moves to. The lists stay outside the repo, because recipe text is private.
- [ ] After the upgrade has run, a second dry run plans nothing.
- [ ] The Comments give the counts (lines read, rewritten, foods re-pointed, grocery units mapped) and the upgrade's time on the 0.24 set.
- [ ] Mike reads the lists before ticket 06 starts.

## Comments
