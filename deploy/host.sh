#!/usr/bin/env bash
# Runs on the town server:
# host.sh <commit> <link to the packed town> <its sha256> <gateway container> <public name> [sha256 of the key to the numbers]
# The gateway is a Caddy container that ends TLS. The town joins its network and its Caddyfile.
set -euo pipefail
sha="$1" link="$2" sum="$3" gateway="$4" site="$5"
# Only the hash of the key comes here. Without it nobody can open the page with the player numbers.
numbers="${6:-}"
name=goliath-falls-town
caddyfile=/etc/caddy/Caddyfile

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl -fsSL --retry 5 --retry-all-errors -o "$work/town.tar.gz" "$link"
echo "$sum  $work/town.tar.gz" | sha256sum -c --quiet
docker build -q -t "$name:$sha" - <"$work/town.tar.gz" >/dev/null
network="$(docker inspect -f '{{range $n, $_ := .NetworkSettings.Networks}}{{println $n}}{{end}}' "$gateway" | head -n 1)"

healthy() {
  for _ in $(seq 1 30); do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" == healthy ]] && return
    sleep 1
  done
  docker logs --tail 50 "$name" >&2
  return 1
}
# A version that cannot read every town stays offline, and the running one is not touched.
if docker inspect "$name" >/dev/null 2>&1; then
  docker run --rm --network none --volume "$name:/data" "$name:$sha" bun town.js check
fi
# A copy of every town from right before the change. It holds hunter names, so only root reads it.
if [[ "$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" == true ]]; then
  copies=/var/backups/goliath-falls-town
  (umask 077 && mkdir -p "$copies" && docker exec "$name" bun town.js copy >"$work/towns.gz")
  gunzip -t "$work/towns.gz"
  mv "$work/towns.gz" "$copies/before-release-$(date +%Y%m%d-%H%M%S).sqlite.gz"
  find "$copies" -name 'before-release-*' | sort -r | tail -n +11 | xargs -r rm
fi
# The old and the new server must never write the same file, so the old one stops first. The pages
# keep asking, so nobody loses a reward in these seconds.
if docker inspect "$name" >/dev/null 2>&1; then
  docker rm -f "$name-old" >/dev/null 2>&1 || true
  docker stop "$name" >/dev/null
  docker rename "$name" "$name-old"
fi
docker run -d --init --name "$name" --network "$network" --restart unless-stopped \
  ${numbers:+--env "NUMBERS_KEY_HASH=$numbers"} \
  --volume "$name:/data" --memory 256m --cpus 0.5 --pids-limit 128 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
  --log-opt max-size=10m --log-opt max-file=3 "$name:$sha" >/dev/null || true
if ! healthy; then
  docker rm -f "$name" >/dev/null 2>&1 || true
  if docker inspect "$name-old" >/dev/null 2>&1; then
    docker rename "$name-old" "$name"
    docker start "$name" >/dev/null
  fi
  echo "The new version did not start, so the old one is back" >&2
  exit 1
fi
docker rm "$name-old" >/dev/null 2>&1 || true

# Other sites live in the same file. It is mounted into the gateway, so it is rewritten in place.
block="$(printf '# BEGIN GOLIATH FALLS\n%s {\n\tencode zstd gzip\n\treverse_proxy %s:8790\n}\n# END GOLIATH FALLS' "$site" "$name")"
if [[ "$(sed -n '/^# BEGIN GOLIATH FALLS$/,/^# END GOLIATH FALLS$/p' "$caddyfile")" != "$block" ]]; then
  cp -p "$caddyfile" "$work/before"
  { sed '/^# BEGIN GOLIATH FALLS$/,/^# END GOLIATH FALLS$/d' "$work/before"; echo "$block"; } >"$work/after"
  cat "$work/after" >"$caddyfile"
  if ! docker exec "$gateway" caddy validate --config "$caddyfile" >"$work/log" 2>&1 ||
    ! docker exec "$gateway" caddy reload --config "$caddyfile" >>"$work/log" 2>&1; then
    cat "$work/before" >"$caddyfile"
    tail -n 5 "$work/log" >&2
    echo "The gateway refused the new site, so its file is as before" >&2
    exit 1
  fi
fi

docker images -q --filter "reference=$name" | tail -n +4 | xargs -r docker rmi >/dev/null 2>&1 || true
echo "Online: $sha"
