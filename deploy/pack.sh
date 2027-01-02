#!/usr/bin/env bash
# Packs the built game and its server into town.tar.gz: pack.sh <version> <commit>
# The server tells both at /api/health, so anyone can see what is online.
set -euo pipefail
version="$1" commit="$2"
cd "$(dirname "$0")/.."
files=https://cdn.goliathfalls.com/play/
GAME_FILES="$files" VITE_WEBSITE=https://goliathfalls.com/ bun run build
# files.sh puts dist/assets there. A page that names anything else would open empty.
for page in dist/*.html; do
  named="$(grep -oE '(src|href)="[^"]*assets/[^"]*"' "$page" | cut -d '"' -f 2)"
  [[ "$named" ]] || { echo "$page names no files" >&2; exit 1; }
  while read -r link; do
    [[ "$link" == "$files"* && -f "dist/${link#"$files"}" ]] || { echo "$page names $link, which is not packed" >&2; exit 1; }
  done <<<"$named"
done
rm -rf pack
mkdir pack
bun build server/town.ts --target bun --outfile pack/town.js \
  --define "process.env.TOWN_VERSION=\"$version\"" --define "process.env.TOWN_COMMIT=\"$commit\""
cp -R dist pack/dist
cp deploy/Dockerfile pack/Dockerfile
tar -C pack -czf town.tar.gz .
