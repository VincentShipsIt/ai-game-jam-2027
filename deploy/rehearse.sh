#!/usr/bin/env bash
# Runs host.sh on a throwaway machine with Docker, next to a gateway with one other site:
# rehearse.sh <packed town> <its commit> <folder with released towns, named <version>_<commit>.tar.gz>
set -euo pipefail
pack="$(realpath "$1")" commit="$2" released="$(realpath "$3")"
cd "$(dirname "$0")"
site=play.goliathfalls.com
mkdir -p /etc/caddy
printf '{\n\tlocal_certs\n}\nother.test {\n\trespond "other"\n}\n' >/etc/caddy/Caddyfile
docker network create rehearsal >/dev/null
# Asked at its own address. Port 443 of the machine itself is sometimes taken.
docker run -d --name gateway --network rehearsal \
  -v /etc/caddy/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2-alpine >/dev/null
at="$(docker inspect -f '{{.NetworkSettings.Networks.rehearsal.IPAddress}}' gateway)"

put() { bash host.sh "$1" "file://$2" "$(sha256sum "$2" | cut -d ' ' -f 1)" gateway "${3:-$site}" ${4:+"$4"}; }
ask() {
  local host="$1" path="$2"
  shift 2
  curl -fsSk --retry 10 --retry-all-errors --retry-delay 1 --resolve "$host:443:$at" "$@" "https://$host$path"
}
must() { [[ "$2" == *"$3"* ]] && echo "ok: $1" || { echo "FAILED: $1 (got: $2)" >&2; exit 1; }; }
running() { docker inspect -f '{{.Config.Image}} {{.State.Running}}' goliath-falls-town; }

put one "$pack"
must "the town answers through the gateway" "$(ask $site /api/health)" '"ok":true'
# The last question of a release, asked here first, so that it is known to say yes and no.
outside() { bash outside.sh "$site" "$1" "${3:-$commit}" "$2" -k --resolve "$site:443:$at"; }
must "a release sees its own version" "$(outside rehearsal "$pack")" "runs rehearsal"
other="$(mktemp -d)"
tar -xzf "$pack" -C "$other"
echo "<!-- other -->" >>"$other/dist/index.html"
tar -C "$other" -czf "$other.tar.gz" .
if TRIES=1 outside v9.9.9 "$pack"; then echo "FAILED: took another version for its own" >&2; exit 1; fi
if TRIES=1 outside rehearsal "$other.tar.gz"; then echo "FAILED: took another page for its own" >&2; exit 1; fi
must "the page knows its server" "$(ask $site /town.html)" town-server
must "the other site is still there" "$(ask other.test /)" other
key="$(ask $site /api/new -X POST | jq -r .key)"

before="$(cat /etc/caddy/Caddyfile)"
put two "$pack"
must "the second version runs" "$(running)" "goliath-falls-town:two true"
must "a town outlives the change" "$(ask $site /api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'
copies=/var/backups/goliath-falls-town
must "the towns were copied before the change" \
  "$(gunzip -c "$copies"/before-release-* >/tmp/before && sqlite3 /tmp/before 'SELECT COUNT(*) FROM towns')" 1
must "only root reads that copy" "$(stat -c '%a %U' "$copies"/before-release-*)" "600 root"
must "the gateway's file is not written twice" "$(cat /etc/caddy/Caddyfile)" "$before"

# The player numbers: a page that only opens with its key, and a file that may break alone.
status() { curl -sk -o /dev/null -w '%{http_code}' --resolve "$site:443:$at" "https://$site$1" "${@:2}"; }
must "without a key there is no page with numbers" "$(status /numbers)" 404
secret="$(head -c 32 /dev/urandom | sha256sum | cut -d ' ' -f 1)"
hash="$(printf %s "$secret" | sha256sum | cut -d ' ' -f 1)"
put two "$pack" "$site" "$hash"
must "the page asks for the key" "$(ask $site /numbers)" 'type="password"'
must "a wrong key stays outside" "$(status /numbers --data key=wrong)" 403
must "the key opens it" "$(status /numbers --data "key=$secret")" 303
docker exec goliath-falls-town sh -c 'rm -f /data/numbers.sqlite-*; echo damaged >/data/numbers.sqlite'
put two "$pack" "$site" "$hash"
must "a town outlives damaged numbers" "$(ask $site /api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'
jar="$(mktemp)"
must "the key still opens the page" "$(status /numbers -c "$jar" --data "key=$secret")" 303
# This page answers 503, which `ask` takes for no answer.
must "the page says what is wrong" \
  "$(curl -sk --resolve "$site:443:$at" "https://$site/numbers" -b "$jar")" "The file for the numbers is damaged"
must "damaged numbers are kept for a look" "$(docker exec goliath-falls-town cat /data/numbers.sqlite)" damaged
docker exec goliath-falls-town rm /data/numbers.sqlite
put two "$pack"

# Going back: a town made by the new version opens in every released one, and again in the new one.
back=0
for old in "$released"/*.tar.gz; do
  IFS=_ read -r version of <<<"$(basename "$old" .tar.gz)"
  put "$of" "$old"
  must "$version is back online" "$(outside "$version" "$old" "$of")" "runs $version"
  must "a town of the new version opens in $version" \
    "$(ask $site /api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'
  back=$((back + 1))
done
must "two released versions were tried" "$back" 2
put two "$pack"
must "the new version is online again" "$(outside rehearsal "$pack")" "runs rehearsal"
must "and the town opens there" "$(ask $site /api/town -X POST -H "authorization: Bearer $key" -d '{}')" '"town"'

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
count() { docker exec goliath-falls-town bun -e "new (require('bun:sqlite').Database)('/data/numbers.sqlite').run(\"$1\")"; }
poll() { docker exec goliath-falls-town bun -e "new (require('bun:sqlite').Database)('/data/votes.sqlite').run(\"$1\")"; }
bash backup.sh "$kept" env
must "without votes there is no copy of them" "$(ls "$kept" | grep -c '^votes-' || true)" 0
poll "CREATE TABLE rounds (id INTEGER PRIMARY KEY)"
poll "CREATE TABLE votes (round INTEGER, village TEXT, giant TEXT)"
poll "INSERT INTO rounds VALUES (1)"
poll "INSERT INTO votes VALUES (1, 'rehearsal', 'keelpicker')"
count "INSERT INTO totals (day, kind, version, json) VALUES (1, 0, 'rehearsal', '{}'), (2, 0, 'rehearsal', '{}')"
for day in $(seq 10 27); do
  echo old >"$kept/towns-2026-12-$day.sqlite.gz"
  echo old >"$kept/numbers-2026-12-$day.jsonl.gz"
  echo old >"$kept/votes-2026-12-$day.sqlite.gz"
done
bash backup.sh "$kept" env
for what in towns numbers votes; do
  must "fourteen copies of the $what stay" "$(ls "$kept" | grep -c "^$what-")" 14
  must "the oldest of the $what go first" "$(ls "$kept" | grep -m 1 "^$what-")" "$what-2026-12-15"
done
must "the numbers are in the backup" "$(gunzip -c "$(ls "$kept"/numbers-* | tail -n 1)")" '"day":"1970-01-03"'
gunzip -c "$(ls "$kept"/votes-* | tail -n 1)" >"$kept/votes"
must "the votes are in the backup" "$(sqlite3 "$kept/votes" 'SELECT * FROM votes')" "1|rehearsal|keelpicker"
count "UPDATE totals SET json = 'broken' WHERE day = 2"
today() { ls "$kept" | grep -c "^$1-$(date +%F)" || true; }
rm "$kept"/{towns,numbers,votes}-"$(date +%F)".*
if bash backup.sh "$kept" env; then echo "FAILED: broken numbers looked fine" >&2; exit 1; fi
must "broken numbers cost neither towns nor votes" "$(today towns)$(today numbers)$(today votes)" 101
count "DELETE FROM totals"
poll "DROP TABLE rounds"
rm "$kept"/{towns,votes}-"$(date +%F)".*
if bash backup.sh "$kept" env; then echo "FAILED: broken votes looked fine" >&2; exit 1; fi
must "broken votes cost neither towns nor numbers" "$(today towns)$(today numbers)$(today votes)" 110
docker exec goliath-falls-town sh -c 'rm /data/votes.sqlite*'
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
