# 08: Reset script, quiet boot, and docs

**What to build:** `tooling/demo/reset.sh`, plus a Demo Instance boot that runs no jobs that are pointless there, plus the docs. See the spec, "Reset".

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] `reset.sh snapshot` makes a `pg_dump` and a tarball of the uploads volume (`.norish/` included) from a running instance on the stock compose file (`docker/docker-compose.example.yml`).
- [ ] `reset.sh restore`:
  1. stops `norish`
  2. restores the dump with `--clean`
  3. replaces the uploads volume from the tarball
  4. runs `FLUSHALL` on Valkey
  5. starts `norish` again

  It fails loudly and leaves the app stopped if any step fails.
- [ ] Under `DEMO_MODE`, boot skips the catalogue refresh, and the scheduler (`packages/queue/src/scheduled-tasks/`) schedules none of the nightly jobs. Migrations and the boot cleanup still run.
- [ ] **Docs:**
  - `DEMO_MODE` in `.env.example`
  - a few lines on the configuration page: what it refuses, the limits, the reset script, and an example cron line
  - one line in the 0.28.0-beta release notes
- [ ] **Tests:** under the flag no nightly job is scheduled and the boot refresh is skipped. Without it, both happen as before.
