# 20: Publish only Norish's port in the compose example

**What to build:** `docker/docker-compose.example.yml` publishes Postgres on 5433 with the password `norish`. Docker's published ports usually bypass `ufw`, so on a public server that database is open.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The `db` service has no `ports:`. Norish's 3000 is the only published port. Obscura, Valkey and the commented-out services already publish none.
- [ ] The compose files in the README, docs quick start and landing publish only Norish's port too. They had no 5433 on 2026-12-03; check the rest.
- [ ] 0.28.0-beta Upgrade notes: existing compose files aren't changed by an upgrade. Remove `5433:5432` from yours, or bind it to `127.0.0.1` if you use it.

`docker-compose.test.yml` keeps its port: the tests connect from the host.
