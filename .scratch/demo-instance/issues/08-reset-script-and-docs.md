# 08: Reset script, quiet boot, and docs

**What to build:** `tooling/demo/reset.sh`, plus a Demo Instance boot that runs no jobs that are pointless there, plus the docs. See the spec, "Reset".

**Blocked by:** 05

**Status:** done

- [x] `reset.sh snapshot` makes a `pg_dump` and a tarball of the uploads volume (`.norish/` included) from a running instance on the stock compose file (`docker/docker-compose.example.yml`).
- [x] `reset.sh restore`:
  1. stops `norish`
  2. restores the dump with `--clean`
  3. replaces the uploads volume from the tarball
  4. runs `FLUSHALL` on Valkey
  5. starts `norish` again

  It fails loudly and leaves the app stopped if any step fails.
- [x] Under `DEMO_MODE`, boot skips the catalogue refresh, and the scheduler (`packages/queue/src/scheduled-tasks/`) schedules none of the nightly jobs. Migrations and the boot cleanup still run.
- [x] **Docs:**
  - `DEMO_MODE` in `.env.example`
  - a few lines on the configuration page: what it refuses, the limits, the reset script, and an example cron line
  - one line in the 0.28.0-beta release notes
- [x] **Tests:** under the flag no nightly job is scheduled and the boot refresh is skipped. Without it, both happen as before.

## Comments

- `tooling/demo/reset.sh snapshot|restore`, bash with a lock (`$DEMO_SNAPSHOT_DIR/.lock`). Reads `COMPOSE_FILE` (default the stock `docker/docker-compose.example.yml`), `COMPOSE_PROJECT_NAME` (compose's own) and `DEMO_SNAPSHOT_DIR` (default `./demo-snapshot`, holding `db.sql` and `uploads.tar`). Both files are written aside and moved in, so a failed snapshot keeps the last good one.
- Restore form: `pg_dump --clean --create --if-exists`, replayed through `psql` on the `postgres` database with `ON_ERROR_STOP`. It drops and recreates the whole database, so objects on either side of the dump, extensions and the migrations table included, cannot leave a mess. Nothing else in the compose file connects to Postgres, so the drop is not blocked once `norish` is stopped.
- Uploads go through `docker compose run --rm --no-deps -T --user root norish`, so the volume name is never guessed; restore empties it with `find -mindepth 1 -delete` (dotfiles included) before untarring.
- Quiet boot is one condition in `initializeScheduledJobs` (`packages/queue/src/scheduled-tasks/producer.ts`): under `DEMO_MODE` it still clears old schedules, then registers none of the nightly jobs and enqueues no boot catalogue refresh. Migrations, the boot cleanup and the first-boot catalogue seed (a no-op once the dump has applied it) still run.
- Test: `tooling/demo/reset.test.ts`, a new `@norish/demo-tooling` workspace package run by `pnpm run test`, drives the script with a fake `docker` on `PATH`. `shellcheck` is not installed here; `bash -n` passes.
- Left: the Docs checkbox, for the docs writer.

### Review (7f3068341..9431cb5f7)

- fix: the flush step fails unless Valkey answers `OK`; the uploads step fails if anything is left after the delete (d36a83c03).
- fix: the lock records its owner's PID; a dead owner's lock is taken over (d36a83c03).
- fix: after `start` the script waits for the health endpoint, at most 300 seconds, and stops the app again if it never answers (d36a83c03, 9431cb5f7).
- fix: test in `__tests__/`, a `typecheck` script, a two-line header, `snapshot_dir` and a local `rc` (468c803b3, b05768c5f).
- fix (docs): where `DEMO_MODE` goes in the stock compose file, a cron example for a host with only the compose file and the script, `PATH` and a log file, the refused actions as a list (00d45f652, 0fdffd42c).
- reject: the two snapshot files are moved one after the other (snapshot is manual and rerun); another connection blocking `DROP DATABASE` (nothing else in the stock stack connects, and the failure is loud); a truncated tarball (a local file written whole).
- reject: one healthy answer hiding a later crash (the endpoint answers only after boot); lock takeover races and PID reuse (noted in the script); a failed `ls` reading as empty (root in the container).
- reject: two identical assertion lines in the test.
- not run: the script against real containers. Other sessions' stacks share this machine, so the fake-`docker` test is the check; a real snapshot and restore on a throwaway stack belongs to ticket 09. `shellcheck` is not installed here.
