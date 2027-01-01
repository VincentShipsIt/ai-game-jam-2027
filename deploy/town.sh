#!/usr/bin/env bash
# Puts main on the town server: TOWN_SSH="ssh user@host" deploy/town.sh
# The server needs Docker and a gateway in the Docker network "shipshit" that ends TLS, sets
# X-Forwarded-For and passes requests to goliath-falls-town:8790.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${TOWN_SSH:?Set TOWN_SSH to the command that reaches the server}"

git fetch -q origin main
sha="$(git rev-parse HEAD)"
if [[ -n "$(git status --porcelain)" || "$sha" != "$(git rev-parse origin/main)" ]]; then
  echo "Only a clean checkout of main goes online" >&2
  exit 1
fi

pack="$(mktemp -d)"
trap 'rm -rf "$pack"' EXIT
bun install --frozen-lockfile
bun run build
bun build server/town.ts --target bun --outfile "$pack/town.js"
cp -R dist "$pack/dist"
cp deploy/Dockerfile "$pack/Dockerfile"

COPYFILE_DISABLE=1 tar -C "$pack" -cz . | $TOWN_SSH "docker build -q -t goliath-falls-town:$sha -"
$TOWN_SSH "bash -s $sha" <<'HOST'
set -euo pipefail
name=goliath-falls-town
healthy() {
  for _ in $(seq 1 30); do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" == healthy ]] && return
    sleep 1
  done
  docker logs --tail 50 "$name" >&2
  return 1
}
# The old and the new server must never write the same file, so the old one stops first. The pages
# keep asking, so nobody loses a reward in these seconds.
docker rm -f "$name-old" >/dev/null 2>&1 || true
if docker inspect "$name" >/dev/null 2>&1; then
  docker stop "$name" >/dev/null
  docker rename "$name" "$name-old"
fi
docker run -d --init --name "$name" --network shipshit --restart unless-stopped \
  --volume goliath-falls-town:/data --memory 256m --cpus 0.5 --pids-limit 128 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
  --log-opt max-size=10m --log-opt max-file=3 "$name:$1" >/dev/null || true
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
echo "Online: $1"
HOST
