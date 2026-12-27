#!/usr/bin/env bash
# The dev services on Apple's `container`, for a Mac without Docker. Same images, names, ports and
# credentials as docker/compose.base.yaml and docker/compose.local.yaml. For development only.
set -euo pipefail

compose="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/docker/compose.base.yaml"
db=norish-db-local
valkey=norish-valkey-local
obscura=norish-obscura-local
volumes="norish_db_data norish_valkey_data"

usage() {
  cat <<'USAGE'
Usage: tooling/macos/stack.sh <command>

  up      Start PostgreSQL, Valkey and Obscura, and wait until they are ready
  down    Stop and remove the containers; the data stays
  status  List the containers
  reset   down, then delete the data (asks first)
USAGE
}

die() {
  echo "stack.sh: $*" >&2
  exit 1
}

# compose_value <key> <pattern>: the one plain value of that key in the compose file. Anything this
# can't read for certain (quotes, a variable, a second match) is an error, never a guess.
compose_value() {
  local value
  value="$(sed -nE "s|^ *$1: *($2) *$|\1|p" "$compose")"
  [[ "$value" =~ ^[A-Za-z0-9._/:@-]+$ ]] || die "can't read one plain $1 ($2) from $compose"
  echo "$value"
}

exists() { container inspect "$1" >/dev/null 2>&1; }
field() { container inspect "$1" 2>/dev/null | jq -r ".[0].$2 // empty"; }
running() { [ "$(field "$1" status.state)" = running ]; }

remove() {
  exists "$1" || return 0
  if running "$1"; then container stop --time 30 "$1" >/dev/null; fi
  container delete "$1" >/dev/null
  echo "Removed $1"
}

# run <name> <options and image...>: leaves a running container alone if it was started with these
# same arguments, and otherwise replaces it. The data is in the volumes.
run() {
  local name="$1" config
  shift
  config="$(printf '%s\n' "$@" | shasum -a 256 | cut -c1-16)"
  if running "$name" && [ "$(field "$name" 'configuration.labels["norish.config"]')" = "$config" ]; then
    return 0
  fi
  remove "$name"
  container run --detach --name "$name" --label "norish.config=$config" "$@" >/dev/null ||
    die "could not start $name; if its port is in use, stop what is using it"
  echo "Started $name"
}

# `container` runs no health checks, so poll. wait_for <name> <command...>
wait_for() {
  local name="$1" deadline=$((SECONDS + 60))
  shift
  until "$@" >/dev/null 2>&1; do
    if ! running "$name" || [ "$SECONDS" -ge "$deadline" ]; then
      container logs "$name" 2>&1 | tail -20 >&2 || true
      die "$name did not become ready"
    fi
    sleep 0.5
  done
}

up() {
  local name db_image valkey_image obscura_image user password database token address
  # Assigned one by one, so that a value that can't be read stops the script.
  db_image="$(compose_value image 'postgres:[^ ]+')"
  valkey_image="$(compose_value image 'valkey/valkey:[^ ]+')"
  obscura_image="$(compose_value image 'norishapp/obscura:[^ ]+')"
  user="$(compose_value POSTGRES_USER '.+')"
  password="$(compose_value POSTGRES_PASSWORD '.+')"
  database="$(compose_value POSTGRES_DB '.+')"
  token="$(compose_value OBSCURA_CDP_TOKEN '.+')"

  for name in $volumes; do
    container volume inspect "$name" >/dev/null 2>&1 || container volume create "$name" >/dev/null
  done

  # A volume is an ext4 disk with a lost+found folder, and initdb wants an empty one: hence PGDATA.
  run "$db" --publish 127.0.0.1:5432:5432 --volume norish_db_data:/var/lib/postgresql/data \
    --env PGDATA=/var/lib/postgresql/data/pgdata --env POSTGRES_USER="$user" \
    --env POSTGRES_PASSWORD="$password" --env POSTGRES_DB="$database" "$db_image"
  run "$valkey" --publish 127.0.0.1:6379:6379 --volume norish_valkey_data:/data "$valkey_image"
  run "$obscura" --publish 127.0.0.1:9222:9222 --env OBSCURA_CDP_TOKEN="$token" "$obscura_image"

  # Over TCP: the server that runs during initdb listens on the Unix socket alone.
  wait_for "$db" container exec "$db" pg_isready --host 127.0.0.1 --username "$user"
  # -e: without it, an error reply such as LOADING also exits 0.
  wait_for "$valkey" container exec "$valkey" valkey-cli -e ping
  # Any HTTP answer will do; without the token it is a 401.
  address="$(field "$obscura" 'status.networks[0].ipv4Address')"
  wait_for "$obscura" curl --silent --max-time 2 "http://${address%/*}:9222/json/version"
  echo "PostgreSQL, Valkey and Obscura are ready"
}

down() {
  local name
  for name in "$obscura" "$valkey" "$db"; do remove "$name"; done
}

reset() {
  local answer="" existing name
  echo "This deletes these volumes, with all their data: $volumes"
  read -r -p "Type 'reset' to continue: " answer || true
  [ "$answer" = reset ] || die "nothing deleted"
  down
  existing="$(container volume list --quiet)"
  for name in $volumes; do
    if grep -qx "$name" <<<"$existing"; then
      container volume delete "$name" >/dev/null
      echo "Deleted $name"
    fi
  done
}

status() {
  container list --all | awk 'NR == 1 || $1 ~ /^norish-(db|valkey|obscura)-local$/'
}

case "${1:-}" in
  up | down | status | reset) ;;
  *)
    usage >&2
    exit 1
    ;;
esac
command -v container >/dev/null ||
  die "install Apple's container first: https://github.com/apple/container/releases"
# Every command needs the service: while it is stopped, containers and volumes look absent.
container system status >/dev/null 2>&1 || container system start --enable-kernel-install
"$1"
