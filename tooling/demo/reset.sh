#!/usr/bin/env bash
# Demo Instance reset: `reset.sh snapshot` saves a running instance, `reset.sh restore` puts it back.
# Reads COMPOSE_FILE (default docker/docker-compose.example.yml), COMPOSE_PROJECT_NAME (compose's
# own default) and DEMO_SNAPSHOT_DIR (default ./demo-snapshot): db.sql and uploads.tar live there.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export COMPOSE_FILE="${COMPOSE_FILE:-$root/docker/docker-compose.example.yml}"
dir="${DEMO_SNAPSHOT_DIR:-$PWD/demo-snapshot}"
step="start"
locked=""

dc() { docker compose "$@"; }

finish() {
  rc=$?
  [ -n "$locked" ] && rmdir "$dir/.lock"
  if [ "$rc" -ne 0 ]; then
    echo "reset.sh: failed at step: $step (exit $rc)" >&2
  fi
}
trap finish EXIT

mkdir -p "$dir"
step="lock"
mkdir "$dir/.lock" 2>/dev/null || { echo "reset.sh: another run holds $dir/.lock" >&2; exit 1; }
locked=1

# The app's own service mounts the uploads volume, so a one-off container on it needs no volume name.
uploads() { dc run --rm --no-deps -T --user root --entrypoint sh norish -c "$1"; }

snapshot() {
  step="dump the database"
  dc exec -T db pg_dump -U postgres --clean --create --if-exists norish >"$dir/db.sql.tmp"
  step="archive the uploads volume"
  uploads 'tar -C /app/uploads -cf - .' >"$dir/uploads.tar.tmp"
  mv "$dir/db.sql.tmp" "$dir/db.sql"
  mv "$dir/uploads.tar.tmp" "$dir/uploads.tar"
}

restore() {
  step="find the snapshot"
  test -s "$dir/db.sql"
  test -s "$dir/uploads.tar"
  step="stop the app"
  dc stop norish
  # --clean --create drops and recreates the whole database, so objects on either side of the dump are handled.
  step="restore the database"
  dc exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q <"$dir/db.sql" >/dev/null
  step="replace the uploads volume"
  uploads 'find /app/uploads -mindepth 1 -delete && tar -C /app/uploads -xf -' <"$dir/uploads.tar"
  step="flush Valkey"
  dc exec -T valkey valkey-cli FLUSHALL >/dev/null
  step="start the app"
  dc start norish
}

case "${1:-}" in
  snapshot) snapshot ;;
  restore) restore ;;
  *) step="read the arguments"; echo "usage: reset.sh snapshot|restore" >&2; exit 2 ;;
esac
