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

if bash host.sh four "file://$pack" 0000 gateway "$site"; then echo "FAILED: took a wrong file" >&2; exit 1; fi
if put five "$pack" 'not { a site'; then echo "FAILED: a broken gateway file stayed" >&2; exit 1; fi
must "the gateway's file is as before" "$(cat /etc/caddy/Caddyfile)" "$before"
must "the other site still answers" "$(ask other.test /)" other
