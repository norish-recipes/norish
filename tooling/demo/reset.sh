#!/usr/bin/env bash
# Demo Instance reset: `snapshot` saves a running instance, `restore` puts it back (hourly cron).
# Reads COMPOSE_FILE, COMPOSE_PROJECT_NAME and DEMO_SNAPSHOT_DIR (default ./demo-snapshot).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export COMPOSE_FILE="${COMPOSE_FILE:-$root/docker/docker-compose.example.yml}"
snapshot_dir="${DEMO_SNAPSHOT_DIR:-$PWD/demo-snapshot}"
step="start"
locked=""

dc() { docker compose "$@"; }

finish() {
  local rc=$?
  [ -n "$locked" ] && rm -rf "$snapshot_dir/.lock"
  if [ "$rc" -ne 0 ]; then
    echo "reset.sh: failed at step: $step (exit $rc)" >&2
  fi
}
trap finish EXIT

mkdir -p "$snapshot_dir"
step="lock"
lock="$snapshot_dir/.lock"
# A lock whose recorded PID is gone is a dead run's leftover. ponytail: two runs racing to take over one can both win.
if ! mkdir "$lock" 2>/dev/null; then
  owner="$(cat "$lock/pid" 2>/dev/null || true)"
  if [ -n "$owner" ] && kill -0 "$owner" 2>/dev/null; then
    echo "reset.sh: another run (pid $owner) holds $lock" >&2
    exit 1
  fi
  rm -rf "$lock"
  mkdir "$lock" 2>/dev/null || { echo "reset.sh: another run holds $lock" >&2; exit 1; }
fi
locked=1
echo $$ >"$lock/pid"

# The app's own service mounts the uploads volume, so a one-off container on it needs no volume name.
uploads() { dc run --rm --no-deps -T --user root --entrypoint sh norish -c "$1"; }

# Asks the app's own health endpoint from inside its container, for up to 5 minutes.
wait_for_app() {
  local probe='const p=(process.env.NEXT_PUBLIC_BASE_PATH||"")+"/api/v1/health/live";require("http").get("http://localhost:3000"+p,{timeout:5000},r=>process.exit(r.statusCode===200?0:1)).on("timeout",()=>process.exit(1)).on("error",()=>process.exit(1))'
  local deadline=$((SECONDS + 300))
  while :; do
    dc exec -T norish node -e "$probe" >/dev/null 2>&1 && return 0
    [ "$SECONDS" -ge "$deadline" ] && return 1
    sleep 3
  done
}

snapshot() {
  step="dump the database"
  dc exec -T db pg_dump -U postgres --clean --create --if-exists norish >"$snapshot_dir/db.sql.tmp"
  step="archive the uploads volume"
  uploads 'tar -C /app/uploads -cf - .' >"$snapshot_dir/uploads.tar.tmp"
  mv "$snapshot_dir/db.sql.tmp" "$snapshot_dir/db.sql"
  mv "$snapshot_dir/uploads.tar.tmp" "$snapshot_dir/uploads.tar"
}

restore() {
  step="find the snapshot"
  test -s "$snapshot_dir/db.sql"
  test -s "$snapshot_dir/uploads.tar"
  step="stop the app"
  dc stop norish
  # --clean --create drops and recreates the whole database, so objects on either side of the dump are handled.
  step="restore the database"
  dc exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q <"$snapshot_dir/db.sql" >/dev/null
  step="replace the uploads volume"
  uploads 'find /app/uploads -mindepth 1 -delete; test -z "$(ls -A /app/uploads)" && tar -C /app/uploads -xf -' <"$snapshot_dir/uploads.tar"
  step="flush Valkey"
  [ "$(dc exec -T valkey valkey-cli FLUSHALL)" = "OK" ]
  step="start the app"
  dc start norish
  # A failed start leaves the app stopped, so a crash-looping container does not keep running.
  wait_for_app || { dc stop norish; exit 1; }
}

case "${1:-}" in
  snapshot) snapshot ;;
  restore) restore ;;
  *) step="read the arguments"; echo "usage: reset.sh snapshot|restore" >&2; exit 2 ;;
esac
