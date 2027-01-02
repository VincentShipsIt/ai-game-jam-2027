#!/usr/bin/env bash
# Packs the built game and its server into town.tar.gz: pack.sh <version> <commit>
# The server tells both at /api/health, so anyone can see what is online.
set -euo pipefail
version="$1" commit="$2"
cd "$(dirname "$0")/.."
VITE_WEBSITE=https://goliathfalls.com/ bun run build
rm -rf pack
mkdir pack
bun build server/town.ts --target bun --outfile pack/town.js \
  --define "process.env.TOWN_VERSION=\"$version\"" --define "process.env.TOWN_COMMIT=\"$commit\""
cp -R dist pack/dist
cp deploy/Dockerfile pack/Dockerfile
tar -C pack -czf town.tar.gz .
