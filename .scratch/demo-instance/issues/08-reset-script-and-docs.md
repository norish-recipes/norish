# 08: Reset script, quiet boot, and docs

**What to build:** `tooling/demo/reset.sh`, plus a Demo Instance boot that runs no jobs that are pointless there, plus the docs. See the spec, "Reset".

**Blocked by:** 05

**Status:** ready-for-agent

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
