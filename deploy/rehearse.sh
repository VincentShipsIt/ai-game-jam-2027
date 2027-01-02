#!/usr/bin/env bash
# Runs host.sh on a throwaway machine with Docker, next to a gateway with one other site.
set -euo pipefail
pack="$(realpath "$1")"
cd "$(dirname "$0")"
site=play.goliathfalls.com
mkdir -p /etc/caddy
printf '{\n\tlocal_certs\n}\nother.test {\n\trespond "other"\n}\n' >/etc/caddy/Caddyfile
docker network create rehearsal >/dev/null
docker run -d --name gateway --network rehearsal -p 443:443 \
  -v /etc/caddy/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2-alpine >/dev/null

put() { bash host.sh "$1" "file://$2" "$(sha256sum "$2" | cut -d ' ' -f 1)" gateway "${3:-$site}"; }
ask() {
  local host="$1" path="$2"
  shift 2
  curl -fsSk --retry 10 --retry-all-errors --retry-delay 1 --resolve "$host:443:127.0.0.1" "$@" "https://$host$path"
}
must() { [[ "$2" == *"$3"* ]] && echo "ok: $1" || { echo "FAILED: $1 (got: $2)" >&2; exit 1; }; }
running() { docker inspect -f '{{.Config.Image}} {{.State.Running}}' goliath-falls-town; }

put one "$pack"
must "the town answers through the gateway" "$(ask $site /api/health)" '"ok":true'
must "it says which version runs" "$(ask $site /api/health)" '"version":"rehearsal","commit":"'
must "the page knows its server" "$(ask $site /town.html)" town-server
must "the other site is still there" "$(ask other.test /)" other
key="$(ask $site /api/new -X POST | jq -r .key)"

before="$(cat /etc/caddy/Caddyfile)"
put two "$pack"
must "the second version runs" "$(running)" "goliath-falls-town:two true"
must "a town outlives the change" "$(ask $site /api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'
must "the gateway's file is not written twice" "$(cat /etc/caddy/Caddyfile)" "$before"

broken="$(mktemp -d)"
tar -xzf "$pack" -C "$broken"
echo 'process.exit(1)' >"$broken/town.js"
tar -C "$broken" -czf "$broken.tar.gz" .
if put three "$broken.tar.gz"; then echo "FAILED: a broken version went online" >&2; exit 1; fi
must "the version before is back" "$(running)" "goliath-falls-town:two true"
must "and answers" "$(ask $site /api/health)" '"ok":true'

# A town that no version can read stands for a version that forgot how to read old towns.
spoil() {
  docker exec goliath-falls-town bun -e \
    "new (require('bun:sqlite').Database)('/data/towns.sqlite').run(\"$1\")"
}
spoil "INSERT INTO towns (secret, state, seen) VALUES ('spoiled', '{}', 0)"
started="$(docker inspect -f '{{.State.StartedAt}}' goliath-falls-town)"
if put four "$pack"; then echo "FAILED: a version that cannot read every town went online" >&2; exit 1; fi
must "the running version was not touched" "$(docker inspect -f '{{.State.StartedAt}}' goliath-falls-town)" "$started"
spoil "DELETE FROM towns WHERE secret = 'spoiled'"

# The backup, restored into an empty server.
kept="$(mktemp -d)"
bash backup.sh "$kept" env
for day in $(seq 10 27); do echo old >"$kept/towns-2026-12-$day.sqlite.gz"; done
bash backup.sh "$kept" env
must "fourteen copies stay" "$(ls "$kept" | wc -l | tr -d ' ')" 14
must "the oldest go first" "$(ls "$kept" | head -n 1)" towns-2026-12-15
mkdir "$kept/restored"
gunzip -c "$(ls "$kept"/towns-*.gz | tail -n 1)" >"$kept/restored/towns.sqlite"
chmod -R a+rwX "$kept"
docker run -d --name restored -p 8791:8790 -v "$kept/restored:/data" goliath-falls-town:two >/dev/null
must "a town opens from the backup" "$(curl -fsS --retry 10 --retry-all-errors --retry-delay 1 \
  http://127.0.0.1:8791/api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'
if bash backup.sh "$kept" false; then echo "FAILED: a failed backup looked fine" >&2; exit 1; fi
must "a failed backup removes nothing" "$(ls -d "$kept"/towns-* | wc -l | tr -d ' ')" 14

if bash host.sh four "file://$pack" 0000 gateway "$site"; then echo "FAILED: took a wrong file" >&2; exit 1; fi
if put five "$pack" 'not { a site'; then echo "FAILED: a broken gateway file stayed" >&2; exit 1; fi
must "the gateway's file is as before" "$(cat /etc/caddy/Caddyfile)" "$before"
must "the other site still answers" "$(ask other.test /)" other
