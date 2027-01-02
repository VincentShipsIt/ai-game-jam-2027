#!/usr/bin/env bash
# Asks like a visitor whether a packed town is the one that answers:
# outside.sh <public name> <version> <commit> <packed town> [options for curl]
set -euo pipefail
site="$1" version="$2" commit="$3" pack="$4"
shift 4
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -xzf "$pack" -C "$work" ./dist/index.html
# The server puts this mark into every page it sends. The packed page does not have it.
mark='<meta name="town-server" content="." />'
said="" page="no answer"
for _ in $(seq 1 "${TRIES:-30}"); do
  said="$(curl -fsS "$@" "https://$site/api/health" || true)"
  if [[ "$(jq -r '.version + " " + .commit' <<<"$said" 2>/dev/null)" == "$version $commit" ]] &&
    curl -fsS "$@" "https://$site/" -o "$work/page"; then
    page="another page"
    if sed "s|<head>$mark|<head>|" "$work/page" | cmp -s - "$work/dist/index.html"; then
      echo "$site runs $version, commit $commit, with the packed page"
      exit 0
    fi
  fi
  sleep 5
done
echo "::error::$site does not run $version, commit $commit. It says: ${said:-nothing}. Its page: $page"
exit 1
